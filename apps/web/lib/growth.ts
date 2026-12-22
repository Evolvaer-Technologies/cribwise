import { growthEventV1, growthStatus, type GrowthActivity } from "@evolvaer/contracts";
import { allowAnalytics, publishedId, type DataOrigin } from "./data-origin";
import { supabase } from "./supabase-browser";

export type GrowthSource={id:string;origin:DataOrigin};
export const growthEnabled=process.env.NEXT_PUBLIC_GROWTH_ENABLED==="true";
export function publishedScope(items:GrowthSource[]) {
  if(items.length>6 || !allowAnalytics(items) || !items.every(h=>h.origin==="published_listing" && publishedId(h.id))) return null;
  return {version:1 as const,origin:"published_listing" as const,listingIds:items.map(h=>h.id)};
}
export async function growth(action:string,input:object={}) {
  if(!growthEnabled || !supabase) throw Error("Unavailable");
  const {data,error}=await supabase.rpc("cribwise_growth",{p_action:action,p_input:input});
  if(error || !data) throw Error("Unavailable");
  return data;
}
export async function preferences() {
  return growthStatus.parse(await growth("status"));
}
export async function measure(name:GrowthActivity,items:GrowthSource[],eventId?:string) {
  try {
    const scope=publishedScope(items);
    if(!growthEnabled || !scope) return false;
    const status=await preferences();
    if(!status.enabled || !status.analytics) return false;
    const event=growthEventV1.parse({...scope,name,id:eventId??crypto.randomUUID()});
    const response=await growth("event",event);
    return typeof response.recorded==="boolean";
  } catch {return false;}
}
