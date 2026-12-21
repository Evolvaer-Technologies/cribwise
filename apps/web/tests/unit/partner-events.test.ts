import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/partners/events/route";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/commerce/context", () => ({ commerceServiceClient: () => ({ rpc }) }));
const partner = randomUUID();
const key = randomBytes(32);
const referral = randomBytes(32).toString("hex");
const ids = { eventId: randomUUID(), orderId: randomUUID() };
const event = { ...ids, kind: "conversion", referral };
function signed(payload: unknown, age = 0) {
  const time = String(Math.floor(Date.now()/1000) - age);
  const body = JSON.stringify(payload);
  const signature = createHmac("sha256", key).update(time + "." + partner + "." + body).digest("hex");
  return new Request("https://example.test/api/partners/events", {
    method: "POST", body, headers: { "x-kw-partner": partner, "x-kw-timestamp": time,
      "x-kw-signature": signature, "content-type": "application/json" },
  });
}
beforeEach(() => {
  vi.stubEnv("KRIBWISE_PARTNER_EVENTS_ENABLED", "true");
  vi.stubEnv("KRIBWISE_PARTNER_KEYS", JSON.stringify({ [partner]: key.toString("hex") }));
});
afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); });

it("fails closed before accounting on disabled, stale, wrong-key and altered events", async () => {
  const altered = signed(event);
  altered.headers.set("x-kw-signature", "0".repeat(64));
  expect((await POST(altered)).status).toBe(401);
  expect((await POST(signed(event, 301))).status).toBe(401);
  const wrong = signed(event);
  wrong.headers.set("x-kw-partner", randomUUID());
  expect((await POST(wrong)).status).toBe(401);
  vi.stubEnv("KRIBWISE_PARTNER_EVENTS_ENABLED", "false");
  expect((await POST(signed(event))).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});
it("forbids unnecessary customer fields, partner-supplied payments and oversized input", async () => {
  expect((await POST(signed({ ...event, email: "private@example.test" }))).status).toBe(400);
  expect((await POST(signed({ ...event, amount: 999 }))).status).toBe(400);
  expect((await POST(signed("x".repeat(2100)))).status).toBe(413);
  expect(rpc).not.toHaveBeenCalled();
});
it("submits a digest and acknowledges repeated conversions without exposing the raw code", async () => {
  rpc.mockReturnValue({ abortSignal: async () => ({ data: "duplicate", error: null }) });
  const response = await POST(signed(event));
  expect(await response.json()).toEqual({ code: "duplicate" });
  expect(rpc).toHaveBeenCalledWith("record_cribwise_partner_event", { p_partner: partner,
    p_event: ids.eventId, p_order: ids.orderId, p_kind: "conversion",
    p_digest: createHash("sha256").update(referral).digest("hex") });
});
it("accepts a reversal without customer identifiers and fails closed on ledger errors", async () => {
  rpc.mockReturnValueOnce({ abortSignal: async () => ({ data: "recorded", error: null }) })
    .mockReturnValueOnce({ abortSignal: async () => ({ error: true }) });
  expect((await POST(signed({ ...ids, kind: "reversal" }))).status).toBe(200);
  expect(rpc.mock.calls[0][1].p_digest).toBeNull();
  expect((await POST(signed(event))).status).toBe(503);
});
