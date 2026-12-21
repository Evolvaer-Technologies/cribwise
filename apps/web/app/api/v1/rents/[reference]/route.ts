import { rents } from "@/lib/server/external/gateway";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ reference: string }> }) {
  return rents(request, (await context.params).reference);
}
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
