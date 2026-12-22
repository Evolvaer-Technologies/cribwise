import type { MetadataRoute } from "next";
import { areaGuides, publicUrl } from "@/lib/server/growth-pages";
export const dynamic="force-dynamic";
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
  if(!publicUrl("/")) return [];
  const guides=await areaGuides();
  return ["/","/how-it-works","/tools/rent",...guides.map(g=>"/areas/"+g.slug)].map(path=>({url:publicUrl(path)!}));
}
