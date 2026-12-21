import { gateway } from "@/lib/server/external/gateway";

export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ product: string; reference: string }> }) {
  const { product, reference } = await context.params;
  return gateway(request, [product, reference]);
}
export const POST = GET;
export function HEAD() { return new Response(null, { status: 405 }); }
