import { rents } from "@/lib/server/external/gateway";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export function GET(request: Request) {
  return rents(request);
}
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
