import { mediaKey } from "../object-key";
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { z } from "zod";
import { pulseMediaConfirmRequest } from "@evolvaer/contracts";

export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store", "Vary": "Authorization" };

function fail(status: number, code: string) {
  return Response.json({ code }, { status, headers });
}

function bearer(request: Request) {
  const value = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i);
  return value?.[1]?.trim() || null;
}

function detectMime(buffer: Uint8Array) {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 &&
      buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 12 && new TextDecoder().decode(buffer.slice(0, 12)).startsWith("RIFF") &&
      new TextDecoder().decode(buffer.slice(8, 12)) === "WEBP") return "image/webp";
  if (buffer.length >= 12 && new TextDecoder().decode(buffer.slice(4, 12)).includes("ftyp")) {
    const head = new TextDecoder().decode(buffer.slice(0, 32));
    if (head.includes("avif") || head.includes("avis")) return "image/avif";
    return "video/mp4";
  }
  if (buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return "video/webm";
  return null;
}

export async function POST(request: Request) {
  const token = bearer(request);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return fail(!token ? 401 : 503, !token ? "unauthorized" : "unavailable");
  try {
    const body = pulseMediaConfirmRequest.parse(await request.json());
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + token } },
    });
    const user = await client.auth.getUser(token);
    if (user.error || !user.data.user) return fail(401, "unauthorized");
    if (body.objectKey !== mediaKey(user.data.user.id, body)) return fail(403, "permission");
    const downloaded = await client.storage.from("pulse-status-media").download(body.objectKey);
    if (downloaded.error || !downloaded.data || downloaded.data.size !== body.size) return fail(422, "invalid_media");
    const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
    if (bytes.byteLength !== body.size) return fail(422, "invalid_media");
    const detected = detectMime(bytes);
    if (!detected || detected !== body.mime) return fail(422, "invalid_media");
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (body.sha256 !== sha256) return fail(422, "invalid_media");
    const confirmed = await client.rpc("confirm_cribwise_pulse_media_upload", {
      p_status_id: body.statusId,
      p_media_id: body.mediaId,
      p_sha256: sha256,
      p_mime: detected,
      p_size: bytes.byteLength,
    });
    if (confirmed.error) return fail(403, "permission");
    return Response.json({ ok: true, sha256, mime: detected, size: bytes.byteLength }, { status: 200, headers });
  } catch (error) {
    if (error instanceof z.ZodError) return fail(400, "invalid");
    return fail(503, "unavailable");
  }
}
