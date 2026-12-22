import { boundedJson } from "./ai/input";
import { stagingId } from "../data-origin";
import type { Listing } from "../../app/houses/catalog";

export type Feed = {
  mode: "sample" | "published" | "unavailable";
  listings: Listing[];
};

function publicLink(value: unknown) {
  if (typeof value !== "string") return;
  const url = new URL(value);
  if (url.protocol === "https:" && !url.username && !url.password) return url.href;
}

export async function loadListings(): Promise<Feed> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url && !key) return { mode: "sample", listings: [] };
  try {
    if (!url || !key) throw new Error("Incomplete Supabase settings");
    const endpoint = new URL("/rest/v1/cribwise_listings", url);
    endpoint.searchParams.set("select", "id,name,area,rent,bills,weeks,deposit,commute,beds,garden,move,source,listing_url,image_url");
    endpoint.searchParams.set("published", "eq.true");
    endpoint.searchParams.set("order", "priority.desc,id.asc");
    endpoint.searchParams.set("limit","1000");
    const signal=AbortSignal.timeout(5000);
    const response = await fetch(endpoint, {
      headers: { apikey: key }, cache: "no-store", signal, redirect:"error"
    });
    if (!response.ok) throw new Error(`Listings request returned ${response.status}`);
    const payload=await boundedJson(response,2_000_000,signal);
    if(!Array.isArray(payload) || payload.length>1000) throw Error("Invalid catalogue");
    const rows: (Omit<Listing, "image"> & { listing_url: string; image_url: string })[] = payload;
    const published = rows.filter(row => !stagingId(row.id));
    if (rows.length && !published.length) return { mode: "sample", listings: [] };
    const listings = published.map(({ listing_url, image_url, ...item }, i) => {
      const listingUrl = publicLink(listing_url);
      const imageUrl = publicLink(image_url);
      if (!listingUrl || !imageUrl || !item.id || !item.name || !(item.rent > 0) ||
          !Number.isFinite(item.bills) || !Number.isInteger(item.weeks)) throw new Error("Invalid listing");
      return { ...item, origin: "published_listing" as const, listingUrl, imageUrl, image: i % 6 };
    });
    return { mode: "published", listings };
  } catch (error) {
    console.error("Could not load Kribwise listings", error instanceof Error ? error.name : "Unknown error");
    return { mode: "unavailable", listings: [] };
  }
}
