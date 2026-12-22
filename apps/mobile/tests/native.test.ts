import { expect, it } from "vitest";
import { listingLink,route,sharedLink,importDraft } from "../links";
import { change, edit, resolve, synchronize, type Change, type Remote, type Server } from "../viewings";
import { randomUUID } from "node:crypto";

const publicUrl="https://www.rightmove.co.uk/properties/123";
it("accepts one supported share, removing query tokens without fetching",()=>{
  expect(sharedLink([{shareType:"text",value:publicUrl+"?key=secret#ref"}])).toBe(publicUrl);
  expect(sharedLink([{shareType:"image",value:publicUrl}])).toBeNull();
  expect(sharedLink(Array(2).fill({shareType:"url",value:publicUrl}))).toBeNull();
  for(const raw of ["file:///etc",publicUrl+" https://x.invalid","http://www.rightmove.co.uk/1",
    "https://www.rightmove.co.uk.bad.invalid/home","https://name@openrent.co.uk/room","https://127.0.0.1/"])
    expect(listingLink(raw)).toBeNull();
  expect(importDraft({verified:false,fields:{weeklyRent:0}}).notes).toContain("Unverified");
});
it("only routes exact non-mutating destinations",()=>{
  for(const name of ["homes","viewings","settings"]) expect(route("kribwise://"+name)).toBe(name);
  for(const url of ["kribwise://viewings?id=123","kribwise://store/pay","kribwise://homes#evil",
    "kribwise://settings/../homes","https://homes","kribwise://user@settings",null]) expect(route(url)).toBeNull();
});
function fixture(){
  const row=edit(undefined,randomUUID(),{title:"Fixture",notes:"local",checks:["safety"]},randomUUID());
  const records=new Map([[row.id,row]]);
  const local={put:async(r:Change)=>{records.set(r.id,r);},list:async()=>Array.from(records.values())};
  const uploaded:Remote={id:row.id,operation:row.operation,revision:1,document:row.document};
  const server:Server={list:async()=>[uploaded],save:async()=>({...uploaded,conflict:false})};
  return {row,local,uploaded,server};
}
it("replays the same operation after interruption and persists confirmation",async()=>{
  const {local,server,row}=fixture();
  await expect(synchronize(local,{...server,save:async()=>{throw Error();}})).rejects.toThrow();
  const pending=(await local.list())[0];
  expect(pending).toEqual(row);
  await local.put(change.parse(JSON.parse(JSON.stringify(pending))));
  await synchronize(local,server);
  expect((await local.list())[0]).toMatchObject({operation:row.operation,pending:false,revision:1});
  await synchronize(local,{...server,save:async()=>{throw Error("Unexpected duplicate");}});
});
it("holds conflicts until an explicit choice and preserves a remote deletion",async()=>{
  const {local,server,uploaded}=fixture();
  const other={...uploaded,revision:2,operation:randomUUID(),document:null};
  await synchronize(local,{save:async()=>({...other,conflict:true}),list:async()=>[other]});
  await synchronize(local,{...server,save:async()=>{throw Error("Unexpected overwrite");}});
  const draft=(await local.list())[0];
  expect(draft.conflict).toEqual(other);
  expect(draft.document?.notes).toBe("local");
  expect(()=>edit(draft,draft.id,null,randomUUID())).toThrow();
  expect(resolve(draft,"server",randomUUID())).toMatchObject({pending:false,document:null});
  expect(resolve(draft,"device",randomUUID())).toMatchObject({pending:true,revision:2,document:draft.document});
});
it("never acknowledges a response for a different operation or stores arbitrary fields",async()=>{
  const {local,server,uploaded,row}=fixture();
  await expect(synchronize(local,{...server,save:async()=>({...uploaded,conflict:false,operation:randomUUID()})})).rejects.toThrow();
  expect((await local.list())[0].pending).toBe(true);
  expect(change.safeParse({...row,document:{...row.document,photo:"private"}}).success).toBe(false);
});
