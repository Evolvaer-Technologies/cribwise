import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { commerceServiceClient } from "@/lib/server/commerce/context";

export const runtime = "nodejs";
const ids = { eventId: z.uuid(), orderId: z.uuid() };
const schema = z.discriminatedUnion("kind", [
  z.strictObject({ ...ids, kind: z.literal("conversion"), referral: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.strictObject({ ...ids, kind: z.literal("reversal") }),
]);
const reply = (status: number, code: string) => Response.json({ code }, {
  status, headers: { "Cache-Control": "no-store" },
});

async function readBytes(request: Request, signal: AbortSignal) {
  if (!request.body || Number(request.headers.get("content-length")) > 2048) return null;
  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const bytes = Buffer.alloc(2048);
  let size = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) return bytes.subarray(0, size);
      if (size + value.length > bytes.length) return null;
      bytes.set(value, size);
      size += value.length;
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}

export async function POST(request: Request) {
  if (process.env.KRIBWISE_PARTNER_EVENTS_ENABLED !== "true") return reply(404, "unavailable");
  const partner = request.headers.get("x-kw-partner") ?? "";
  const timestamp = request.headers.get("x-kw-timestamp") ?? "";
  const signature = request.headers.get("x-kw-signature") ?? "";
  const denied = () => reply(401, "unverified");
  if (!z.uuid().safeParse(partner).success || !/^\d{10}$/.test(timestamp) ||
      !/^[0-9a-f]{64}$/.test(signature) ||
      Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return denied();
  try {
    const keys = JSON.parse(process.env.KRIBWISE_PARTNER_KEYS ?? "{}");
    const key = keys[partner];
    if (typeof key !== "string" || !/^[0-9a-f]{64}$/.test(key)) return denied();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    const bytes = await readBytes(request, signal);
    if (!bytes) return reply(413, "invalid_event");
    const expected = createHmac("sha256", Buffer.from(key, "hex"))
      .update(timestamp + "." + partner + ".").update(bytes).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return denied();
    let event;
    try {
      event = schema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    } catch { return reply(400, "invalid_event"); }
    const service = commerceServiceClient("partner");
    if (!service) return reply(503, "unavailable");
    const { data, error } = await service.rpc("record_cribwise_partner_event", {
      p_partner: partner, p_event: event.eventId, p_order: event.orderId, p_kind: event.kind,
      p_digest: event.kind === "conversion" ? createHash("sha256").update(event.referral).digest("hex") : null,
    }).abortSignal(signal);
    if (!error && (data === "recorded" || data === "duplicate")) return reply(200, data);
    if (!error && (data === "conflict" || data === "rejected")) return reply(409, data);
    return reply(503, "unavailable");
  } catch { return reply(503, "unavailable"); }
}
