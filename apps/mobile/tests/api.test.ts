import { afterEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bearer, parseAnswer, services, settings, timedFetch } from "../api";
import { examples } from "@evolvaer/client/examples";
import { rankCosts } from "@evolvaer/client/pricing";
import { catalogue } from "@evolvaer/client/homes";

const request = vi.hoisted(() => vi.fn());
vi.mock("expo/fetch", () => ({fetch: request}));
const config = settings("https://site.invalid", "https://auth.invalid", "sb_publishable_test")!;
const auth = (id: string | null, anonymous = false) => ({
  auth: { getSession: async () => ({ data: {
    session: id && { user: { id, is_anonymous: anonymous }, access_token: "synthetic" },
  } }) },
}) as unknown as SupabaseClient;
afterEach(() => { request.mockReset(); vi.useRealTimers(); });

it("rejects insecure service origins and privileged keys", () => {
  expect(config).toBeTruthy();
  for (const url of ["http://site.invalid","https://secret@site.invalid","https://site.invalid/path"])
    expect(settings(url,config.url,config.key)).toBeNull();
  expect(settings(config.origin,config.url,"sb_secret_test")).toBeNull();
});

it("old screens cannot reuse another account's credentials or act anonymously", async () => {
  expect(await bearer(auth("one"),"one")).toBe("synthetic");
  for (const session of [auth("two"),auth("one",true),auth(null)]) {
    const api = services(config,session,"one");
    await expect(api.ask("Check bills",false,undefined,new AbortController().signal)).rejects.toThrow();
    await expect(api.community.groups()).rejects.toThrow();
  }
  expect(request).not.toHaveBeenCalled();
});

it("network, oversized responses, cancellation and invalid passports fail closed", async () => {
  const api = services(config,auth("one"),"one");
  const signal = new AbortController().signal;
  request.mockRejectedValueOnce(Error("private")).mockResolvedValueOnce(new Response("{}",{
    headers:{"content-length":"9999999"},
  })).mockResolvedValueOnce(new Response("{}"));
  await expect(api.homes(signal)).rejects.toThrow("Network unavailable");
  await expect(api.homes(signal)).rejects.toThrow();
  await expect(api.passport("96b32d59-b6d5-47c7-b4f9-b12d2aafb90b",signal)).rejects.toThrow();
  expect(request.mock.calls[2][1].headers).toBeUndefined();
  vi.useFakeTimers();
  request.mockImplementationOnce((_,options)=>new Promise((_,reject)=>{
    options.signal.addEventListener("abort",()=>reject(Error()));
  }));
  const deadline = expect(timedFetch(config.origin)).rejects.toThrow("Network unavailable");
  await vi.advanceTimersByTimeAsync(18001);
  await deadline;
});

it("assistant uses the signed-in API and distinguishes unavailable intelligence", async () => {
  const api = services(config,auth("one"),"one");
  request.mockResolvedValueOnce(new Response('event: error\ndata: {"code":"unavailable"}\n\n',{
    headers:{"Content-Type":"text/event-stream"},
  }));
  await expect(api.ask("How do bills work?",false,undefined,new AbortController().signal)).rejects.toThrow();
  const [url,options] = request.mock.calls[0];
  expect(url).toBe("https://site.invalid/api/assistant");
  expect(options.headers.Authorization).toBe("Bearer synthetic");
  expect(JSON.parse(options.body).allowAI).toBe(false);
  expect(options.redirect).toBe("error");
  expect(()=>parseAnswer('event: result\ndata: {}\n\n')).toThrow();
});

it("uses the same weekly and contract winners as Compare on web", () => {
  const homes=examples.slice(0,2);
  expect(rankCosts(homes,"weekly")?.lowest).toBe(142);
  expect(rankCosts(homes,"contract")?.lowest).toBe(6424);
  expect(rankCosts(homes.map(x=>({...x,deposit:null})),"deposit")).toBeNull();
  expect(catalogue.safeParse({available:true,listings:homes,records:[]}).success).toBe(false);
});

it("reads the existing assistant event contract and retains evidence limitations",()=>{
  const result = {
    tool:"explain_housing", financialCalculation:null, claims:[], calculations:[], suggestedActions:[],
    evidence:[{id:"fixture",label:"Rental advert",limitation:"Unverified"}],
    answer:{title:"Bills",summary:"Check the cap",supportingFacts:[],personalImplications:["Allow for usage"],
      uncertainties:["Cap unknown"],recommendedQuestions:["What is included?"],evidenceIds:["fixture"],
      knowledgeReferences:[],mode:"deterministic"},
    context:{propertyId:null,comparisonId:null,groupId:null,locationComparisonId:null,housingProfileId:null,housingProfileVersion:null},
  };
  const answer=parseAnswer("event: status\ndata: {}\n\nevent: result\ndata: "+JSON.stringify(result)+"\n\n");
  expect(answer.answer.uncertainties).toEqual(["Cap unknown"]);
  expect(answer.evidence[0].limitation).toBe("Unverified");
});

it("sends the signed-in bearer only to the configured group service",async()=>{
  const api=services(config,auth("one"),"one");
  request.mockResolvedValueOnce(Response.json([{id:"96b32d59-b6d5-47c7-b4f9-b12d2aafb90b",name:"Household"}]));
  const groups=await api.community.groups();
  expect(groups[0].name).toBe("Household");
  expect(new URL(request.mock.calls[0][0]).origin).toBe(config.url);
  expect(request.mock.calls[0][1].headers.get("Authorization")).toBe("Bearer synthetic");
});
