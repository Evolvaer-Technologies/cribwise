import { observe } from "./operations";
import { boundedJson } from "./ai/input";
import { publishedId, stagingId } from "../data-origin";
import type { Listing } from "../../app/houses/catalog";

export type Feed =
  | { mode: "sample" | "unavailable"; listings: Listing[] }
  | { mode: "published"; listings: Listing[]; verification: "available" | "unavailable" };

function publicLink(value: unknown) {
  if (typeof value !== "string") return;
  const url = new URL(value);
  if (url.protocol === "https:" && !url.username && !url.password) return url.href;
}

export async function loadListings(listingId?: string): Promise<Feed> {
  if (listingId && !publishedId(listingId)) return { mode: "unavailable", listings: [] };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url && !key) return { mode: "sample", listings: [] };
  try {
    if (!url || !key) throw new Error("Incomplete Supabase settings");
    const endpoint = new URL("/rest/v1/cribwise_listings", url);
    endpoint.searchParams.set("select", "id,name,area,rent,bills,weeks,deposit,commute,beds,garden,move,source,listing_url,image_url");
    endpoint.searchParams.set("published", "eq.true");
    endpoint.searchParams.set("order", "priority.desc,id.asc");
    if (listingId) endpoint.searchParams.set("id", "eq." + listingId);
    endpoint.searchParams.set("limit", listingId ? "1" : "1000");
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
    const verifiedEndpoint = new URL("/rest/v1/rpc/cribwise_verified_listing_ids", url);
    let verifiedIds: Set<string> | undefined;
    try {
      const verificationSignal = AbortSignal.timeout(5000);
      const verifiedResponse = await fetch(verifiedEndpoint, {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: "{}",
        cache: "no-store",
        signal: verificationSignal,
        redirect: "error",
      });
      if (!verifiedResponse.ok) throw new Error("Verification lookup unavailable");
      const ids = await boundedJson(verifiedResponse, 100_000, verificationSignal);
      if (!Array.isArray(ids) || !ids.every(id =>
        typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))
        throw new Error("Invalid verification lookup");
      verifiedIds = new Set(ids.map(id => id.toLowerCase()));
    } catch {
      observe("catalogue", 503);
    }
    const listings = published.map(({ listing_url, image_url, ...item }, i) => {
      const listingUrl = publicLink(listing_url);
      const imageUrl = publicLink(image_url);
      if (!listingUrl || !imageUrl || !item.id || !item.name || !(item.rent > 0) ||
          !Number.isFinite(item.bills) || !Number.isInteger(item.weeks)) throw new Error("Invalid listing");
      return { ...item, origin: "published_listing" as const, listingUrl, imageUrl, image: i % 6,
        ...(verifiedIds ? { verifiedContributor: verifiedIds.has(item.id.toLowerCase()) } : {}) };
    });
    return { mode: "published", listings, verification: verifiedIds ? "available" : "unavailable" };
  } catch {
    observe("catalogue", 503);
    return { mode: "unavailable", listings: [] };
  }
}
