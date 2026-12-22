import { boundedJson } from "./ai/input";
import "server-only";
import type { Metadata } from "next";
import { cache } from "react";
import { z } from "zod";

export function publicUrl(path:string) {
  try {
    const base=new URL(process.env.KRIBWISE_SITE_ORIGIN??"");
    if(base.protocol!=="https:" || base.username || base.password || base.pathname!=="/" || base.search || base.hash) return undefined;
    return base.origin+path;
  } catch {return undefined;}
}
export function pageMetadata(path:string,title:string,description:string):Metadata {
  const canonical=publicUrl(path);
  return {title,description,alternates:canonical?{canonical}:undefined,
    openGraph:canonical?{title,description,url:canonical,type:"website"}:undefined,
    robots:{index:!!canonical,follow:true}};
}
export function schema(type:string,path:string,name:string,description:string) {
  return JSON.stringify({"@context":"https://schema.org","@type":type,name,description,url:publicUrl(path),
    ...(type==="WebApplication"?{applicationCategory:"EducationalApplication",operatingSystem:"Any"}:{})}).replace(/</g,"\\u003c");
}
const guide=z.strictObject({
  area:z.string(),slug:z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),editorial:z.string().min(240),
  reviewed_at:z.string(),listings:z.int().min(10),weekly_minor:z.int().positive(),
  earliest:z.string(),latest:z.string(),attribution:z.array(z.string()).min(1),
});
export const areaGuides=cache(async()=>{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!url || !key || process.env.KRIBWISE_AREA_GUIDES!=="true") return [];
  try {
    const signal=AbortSignal.timeout(3000);
    const response=await fetch(new URL("/rest/v1/rpc/cribwise_area_guides",url),{
      method:"POST",headers:{apikey:key,"Content-Type":"application/json"},body:"{}",cache:"no-store",
      signal,redirect:"error",
    });
    return response.ok?guide.array().max(50).parse(await boundedJson(response,1_000_000,signal)):[];
  } catch {return [];}
});
