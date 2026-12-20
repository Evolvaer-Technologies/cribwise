import { homesDirectory } from "../../../lib/server/homes";

// Reuse the reviewed Homes display catalogue. No search input or raw property rows.
export function GET() {
  return Response.json(homesDirectory().filter(row=>row.propertyId).map(
    ({propertyId,listingId,label,address,postcode})=>({propertyId,listingId,label,address,postcode})
  ),{headers:{"Cache-Control":"no-store"}});
}
