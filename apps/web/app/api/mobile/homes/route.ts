import { catalogue } from "@evolvaer/client/homes";
import { homesDirectory } from "@/lib/server/homes";
import { loadListings } from "@/lib/server/listings";
import { publishedId } from "@/lib/data-origin";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const feed = await loadListings();
  const directory = homesDirectory().filter(row => row.propertyId && publishedId(row.propertyId));
  const links = new Map(directory.map(row => [row.listingId, row.propertyId]));
  const payload = catalogue.safeParse({
    available: feed.mode === "published",
    listings: feed.mode === "published" ? feed.listings.filter(row => publishedId(row.id))
      .map(row => ({ ...row, propertyId: links.get(row.id) ?? null })) : [],
    records: directory.filter(row => !row.listingId),
  });
  if (!payload.success || (feed.mode !== "published" && !payload.data.records.length))
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  return Response.json(payload.data, { headers });
}
