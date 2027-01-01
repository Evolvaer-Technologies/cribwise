import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ mediaId: string }> }) {
  const { mediaId } = await context.params;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return new Response("Unavailable", { status: 503, headers: { "Cache-Control": "private, no-store" } });
  try {
    const statusId = new URL(request.url).searchParams.get("status");
    if (!statusId) return new Response("Unavailable", { status: 400, headers: { "Cache-Control": "private, no-store" } });
    const client = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const status = await client.from("cribwise_property_status_feed").select("id,expires_at").eq("id", statusId).maybeSingle();
    if (status.error || !status.data || new Date(status.data.expires_at).getTime() <= Date.now()) {
      return new Response("Unavailable", { status: 404, headers: { "Cache-Control": "private, no-store" } });
    }
    const media = await client.from("cribwise_property_status_media")
      .select("object_key,processed_object_key,upload_state,processing_state")
      .eq("id", mediaId).eq("status_id", statusId).maybeSingle();
    if (media.error || !media.data || media.data.upload_state !== "processed" || media.data.processing_state !== "processed") {
      return new Response("Unavailable", { status: 404, headers: { "Cache-Control": "private, no-store" } });
    }
    const objectKey = media.data.processed_object_key ?? media.data.object_key;
    const signed = await client.storage.from("pulse-status-media").createSignedUrl(objectKey, 300);
    if (signed.error || !signed.data?.signedUrl) {
      return new Response("Unavailable", { status: 503, headers: { "Cache-Control": "private, no-store" } });
    }
    return Response.redirect(signed.data.signedUrl, 302);
  } catch {
    return new Response("Unavailable", { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
