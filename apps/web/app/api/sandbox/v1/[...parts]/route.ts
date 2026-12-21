import { gateway } from "@/lib/server/external/gateway";

export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ parts: string[] }> }) {
  return gateway(request, (await context.params).parts, true);
}
export const POST = GET;
export function HEAD() { return new Response(null, { status: 405 }); }
