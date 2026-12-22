import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { imported, listingLink } from "./links";
import { remote, type Server } from "./viewings";

const preferences = z.object({
  categories:z.array(z.string()),emailEnabled:z.boolean(),pushEnabled:z.boolean(),emailFrequency:z.string(),
  quietStart:z.string().nullable(),quietEnd:z.string().nullable(),timezone:z.string(),
  digestTime:z.string(),financialThresholdPercent:z.number(),
});
const store = z.object({subject:z.string().regex(/^[a-f0-9]{64}$/),products:z.array(z.string()).min(1)});
export function nativeServices(client:SupabaseClient, owner:string, site:string,
  token:()=>Promise<string>, send:typeof fetch) {
  let nextVerification=0;
  async function rpc(name:string, args:Record<string,unknown>={}) {
    const {data,error}=await client.rpc(name,args);
    if(error) throw Error("Unconfirmed request");
    return data;
  }
  async function getPreferences(){
    return preferences.parse(await rpc("get_cribwise_notification_preferences"));
  }
  const viewings:Server={
    async save(row){
      return remote.extend({conflict:z.boolean()}).parse(await rpc("save_cribwise_mobile_viewing",{
        p_account:owner,p_id:row.id,p_revision:row.revision,p_operation:row.operation,p_document:row.document,
      }));
    },
    async list(){
      return remote.array().max(200).parse(await rpc("cribwise_mobile_viewings",{p_account:owner}));
    },
  };
  return {
    viewings,getPreferences,
    async preview(value:string) {
      const url=listingLink(value);
      if(!url) throw Error("Unsupported link");
      await token();
      const response=await send(site+"/api/extract",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({url})});
      if(!response.ok) throw Error("Listing unavailable");
      return imported.parse(await response.json());
    },
    async preferences(enabled:boolean) {
      const p=await getPreferences();
      return preferences.parse(await rpc("set_cribwise_notification_preferences",{
        p_categories:p.categories,p_email_enabled:p.emailEnabled,p_push_enabled:enabled,
        p_email_frequency:p.emailFrequency,p_quiet_start:p.quietStart,p_quiet_end:p.quietEnd,
        p_timezone:p.timezone,p_digest_time:p.digestTime,p_financial_threshold_percent:p.financialThresholdPercent,
      }));
    },
    register:(id:string,platform:string,value:string)=>rpc("register_cribwise_notification_device",{
      p_device_id:id,p_platform:platform,p_device_token:value,
    }),
    revoke:(id:string)=>rpc("revoke_cribwise_notification_device",{p_device_id:id}),
    async residences(){
      return z.array(z.object({id:z.uuid(),name:z.string(),role:z.string(),currency:z.literal("GBP")}))
        .parse(await rpc("list_cribwise_residences")).filter(item=>item.role==="owner");
    },
    async history(home:string){
      return z.array(z.object({month:z.iso.date(),total:z.int().nullable(),utilities:z.int().nullable()})).max(12)
        .parse(await rpc("cribwise_living_plus",{p_home:z.uuid().parse(home),p_until:new Date().toISOString().slice(0,7)+"-01"}));
    },
    async entitled() {
      return z.boolean().parse(await rpc("check_cribwise_capability",{p_capability:"living.plus",p_organization_id:null}));
    },
    async verify() {
      const delay=nextVerification-Date.now();
      if(delay>0) await new Promise(resolve=>setTimeout(resolve,Math.min(delay,2100)));
      const response=await send(site+"/api/mobile/store",{method:"POST",headers:{Authorization:"Bearer "+await token()}});
      nextVerification=Date.now()+2100;
      if(!response.ok) throw Error("Store verification unavailable");
      return store.parse(await response.json());
    },
  };
}
