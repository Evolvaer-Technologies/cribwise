import { afterEach, expect, it, vi } from "vitest";
import { publicUrl, schema } from "@/lib/server/growth-pages";
import sitemap from "@/app/sitemap";
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it("fails closed without a trusted HTTPS canonical origin",async()=>{
  vi.stubEnv("KRIBWISE_SITE_ORIGIN","http://insecure.test");
  expect(publicUrl("/")).toBeUndefined();
  expect(await sitemap()).toEqual([]);
});
it("indexes only reviewed guides and public tools and escapes structured data",async()=>{
  vi.stubEnv("KRIBWISE_SITE_ORIGIN","https://public.test");
  vi.stubEnv("KRIBWISE_AREA_GUIDES","true");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://fixture.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY","public");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json([{
    slug:"district",area:"District",listings:10,editorial:"Reviewed context. ".repeat(20),
    reviewed_at:"2026-01-01",earliest:"2026-01-01",latest:"2026-01-02",weekly_minor:11000,attribution:["source"],
  }])));
  const urls=(await sitemap()).map(entry=>entry.url);
  expect(urls).toEqual(["https://public.test/","https://public.test/how-it-works","https://public.test/tools/rent","https://public.test/areas/district"]);
  const markup=schema("WebPage","/areas/district","</script>","District guide");
  expect(markup).not.toContain("</script>");
  expect(JSON.parse(markup).name).toBe("</script>");
});
