import {afterEach,expect,it,vi} from "vitest";
import type {Services} from "../api";

const sdk=vi.hoisted(()=>({
  isConfigured:async()=>true,getAppUserID:async()=>"buyer", logIn:vi.fn(),
  purchasePackage:vi.fn(), restorePurchases:vi.fn(),
  getOfferings:async()=>({current:{availablePackages:["plan","unknown"].map(identifier=>({
    product:{identifier},packageType:"MONTHLY"
  }))}}),
}));
vi.mock("react-native",()=>({Platform:{OS:"ios"}}));
vi.mock("react-native-purchases",()=>({default:sdk}));
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.clearAllMocks();});

it("checks buyer, allowlist and existing access before payment and rechecks restore centrally",async()=>{
  vi.stubEnv("EXPO_PUBLIC_IOS_PURCHASES_KEY","appl_fixture");
  const {offers,checkout}=await import("../billing");
  const entitled=vi.fn().mockResolvedValue(false);
  const verify=vi.fn().mockResolvedValue({subject:"buyer",products:["plan"]});
  const api={native:{verify,entitled}} as unknown as Services;
  const choices=await offers(api);
  expect(choices.packages).toHaveLength(1);
  await expect(checkout(api,{choices:{...choices,subject:"other"},index:0})).rejects.toThrow();
  entitled.mockResolvedValueOnce(true);
  await expect(checkout(api,{choices,index:0})).rejects.toThrow();
  expect(sdk.purchasePackage).not.toHaveBeenCalled();
  vi.useFakeTimers();
  const result=checkout(api);
  await vi.advanceTimersByTimeAsync(2200);
  expect(await result).toBe(false);
  expect(sdk.restorePurchases).toHaveBeenCalledOnce();
  expect(verify).toHaveBeenCalledTimes(5);
});
