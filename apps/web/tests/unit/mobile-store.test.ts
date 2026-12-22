import { expect,it } from "vitest";
import { storeExpiry } from "@/lib/server/commerce/store";

const expires_date="2030-01-01T00:00:00Z";
function receipt(overrides:Record<string,unknown>={}) {
  return {subscriber:{original_app_user_id:"user",entitlements:{"living.plus":{expires_date,product_identifier:"plus"}},
    subscriptions:{plus:{expires_date,store:"app_store",is_sandbox:false,...overrides}}}};
}
it("rejects transferred identities, refunds, sandbox purchases and invalid products",()=>{
  expect(()=>storeExpiry(receipt(),"other",["plus"],true,0)).toThrow();
  for(const change of [{is_sandbox:true},{store:"stripe"},{expires_date:null},{refunded_at:"date"},{ownership_type:"FAMILY_SHARED"}])
    expect(storeExpiry(receipt(change),"user",["plus"],true,0)).toBeNull();
  expect(storeExpiry(receipt(),"user",["other"],true,0)).toBeNull();
  expect(storeExpiry(receipt(),"user",["plus"],true,Date.parse(expires_date))).toBeNull();
});
it("uses the earlier expiry for the correct store environment",()=>{
  const expiry="2029-01-01T00:00:00.000Z";
  expect(storeExpiry(receipt({store:"play_store",expires_date:expiry}),"user",["plus"],true,0)).toBe(expiry);
  expect(storeExpiry(receipt({is_sandbox:true,expires_date:expiry}),"user",["plus"],false,0)).toBe(expiry);
});
