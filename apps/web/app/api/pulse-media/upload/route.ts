import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { pulseMediaUploadRequest, pulseMediaUploadResponse } from "@evolvaer/contracts";

export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store", "Vary": "Authorization" };

function fail(status: number, code: string) {
  return Response.json({ code }, { status, headers });
}

function bearer(request: Request) {
  const value = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i);
  return value?.[1]?.trim() || null;
}

export async function POST(request: Request) {
  const token = bearer(request);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return fail(!token ? 401 : 503, !token ? "unauthorized" : "unavailable");
  try {
    const body = pulseMediaUploadRequest.parse(await request.json());
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + token } },
    });
    const user = await client.auth.getUser(token);
    if (user.error || !user.data.user) return fail(401, "unauthorized");
    const prepared = await client.rpc("prepare_cribwise_pulse_media", {
      p_status_id: body.statusId,
      p_media_id: body.mediaId,
      p_kind: body.kind,
      p_alt: body.alt,
      p_overlay: body.overlay ?? "",
      p_mime: body.mime,
      p_size: body.size,
      p_zoom: body.zoom ?? 1,
      p_x: body.x ?? 50,
      p_y: body.y ?? 50,
      p_muted: body.muted ?? true,
      p_duration: body.duration ?? null,
      p_start: body.start ?? null,
      p_end: body.end ?? null,
      p_poster: body.poster ?? null,
      p_is_cover: body.isCover ?? false,
    });
    if (prepared.error) return fail(403, "permission");
    const record = prepared.data;
    if (!record || typeof record !== "object") return fail(503, "unavailable");
    const objectKey = String(record.objectKey ?? "");
    if (!objectKey.startsWith(user.data.user.id + "/")) return fail(403, "permission");
    const extension = body.mime === "image/jpeg" ? "jpg" : body.mime === "image/png" ? "png" :
      body.mime === "image/webp" ? "webp" : body.mime === "image/avif" ? "avif" :
      body.mime === "video/mp4" ? "mp4" : body.mime === "video/webm" ? "webm" : "mov";
    const path = objectKey + "." + extension;
    const signed = await client.storage.from("pulse-status-media").createSignedUploadUrl(path);
    if (signed.error || !signed.data) return fail(503, "storage");
    const response = pulseMediaUploadResponse.parse({
      bucket: "pulse-status-media",
      objectKey: path,
      path,
      token: signed.data.token,
      signedUrl: signed.data.signedUrl,
    });
    return Response.json(response, { status: 201, headers });
  } catch (error) {
    if (error instanceof z.ZodError) return fail(400, "invalid");
    return fail(503, "unavailable");
  }
}
