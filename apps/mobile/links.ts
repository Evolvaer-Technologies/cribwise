import { z } from "zod";

const domains=["rightmove.co.uk","zoopla.co.uk","openrent.co.uk","spareroom.co.uk","amberstudent.com","unitestudents.com","sturents.com"];
export function listingLink(raw:string) {
  const value=raw.trim();
  if(value.length>1800 || /[\s\\]/.test(value) || !value.startsWith("https://")) return null;
  try {
    const url=new URL(value);
    if(url.port || url.username || url.password || url.pathname==="/" ||
      !domains.some(host=>url.hostname===host || url.hostname==="www."+host)) return null;
    // Drop tracking and share tokens before preview. Never follow arbitrary payload URLs.
    return url.origin+url.pathname;
  } catch { return null; }
}
export function sharedLink(items: {shareType:string;value:string}[]){
  return items.length===1 && ["text","url"].includes(items[0].shareType) ? listingLink(items[0].value) : null;
}
export function route(value:unknown) {
  if(typeof value!=="string" || value.length>80 || !value.startsWith("kribwise://")) return null;
  const target=value.slice("kribwise://".length);
  return target==="homes" || target==="viewings" || target==="settings" ? target : null;
}
export const imported=z.object({
  verified:z.literal(false),
  fields:z.object({name:z.string().max(200).optional(),area:z.string().max(200).optional(),
    weeklyRent:z.number().nonnegative().optional(),deposit:z.number().nonnegative().optional(),
    contractWeeks:z.int().positive().optional(),bills:z.enum(["included","excluded","partial"]).optional()}),
});
export function importDraft(data:z.infer<typeof imported>) {
  const {name,area,weeklyRent,deposit,contractWeeks,bills}=data.fields;
  return {title:(name || area || "Imported listing").slice(0,120),checks:[],notes:[
    "Unverified listing. Confirm with the advertiser.",area,weeklyRent!==undefined?"Weekly rent £"+weeklyRent:null,
    deposit!==undefined?"Deposit £"+deposit:null,contractWeeks?contractWeeks+" weeks":null,bills?"Bills "+bills:null,
  ].filter(Boolean).join("\n")};
}
