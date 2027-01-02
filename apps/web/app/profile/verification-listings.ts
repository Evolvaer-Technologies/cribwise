import { stagingId } from "../../lib/data-origin";
import { supabase } from "../../lib/supabase-browser";

export type VerificationListing = {
  id: string; name: string; area: string; source: string; listing_url: string; image_url?: string;
  beds: number; weeks: number; move: string; published: boolean;
};

export const reference = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export function publicHttps(value: string) {
  try {
    const url = new URL(value);
    return value.startsWith("https://") && url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}

export function supported(row: VerificationListing) {
  return row?.published === true && reference.test(row.id) && !stagingId(row.id.toLowerCase()) &&
    [row.name, row.area, row.source, row.move].every(field => typeof field === "string" && field.trim()) &&
    Number.isInteger(row.beds) && row.beds > 0 && Number.isInteger(row.weeks) && row.weeks > 0 &&
    publicHttps(row.listing_url);
}

export async function publishedListings(id?: string, batch?: { ids: string[]; signal: AbortSignal }): Promise<VerificationListing[]> {
  if (!supabase || (id && !reference.test(id))) throw new Error("Catalogue unavailable");
  const table = supabase.from("cribwise_listings");
  const fields = "id,name,area,source,listing_url,beds,weeks,move,published";
  let query = (batch ? table.select(`${fields},image_url`) : table.select(fields)).eq("published",true);
  if (batch) {
    if (!batch.ids.length || batch.ids.length > 40 || !batch.ids.every(value => reference.test(value))) throw new Error("Invalid batch");
    query = query.in("id", batch.ids);
  }
  if (id) query = query.eq("id", id);
  const { data, error } = await query.order("priority", { ascending: false }).order("id")
    .limit(id ? 1 : 1000).abortSignal(batch?.signal ?? AbortSignal.timeout(8000));
  if (error || !Array.isArray(data)) throw new Error("Catalogue unavailable");
  return data.filter(supported);
}
