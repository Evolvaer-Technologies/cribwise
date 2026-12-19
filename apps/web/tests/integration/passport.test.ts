import { beforeEach, afterEach, test, expect, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "../setup";
import { GET } from "@/app/api/properties/[propertyId]/route";
import { POST } from "@/app/api/properties/[propertyId]/corrections/route";
import { PropertyPassportSchema } from "@evolvaer/contracts";

const id = "00000000-0000-4000-8000-000000000010";
const context = { params: Promise.resolve({ propertyId: id }) };
const base = "https://passport.invalid",
  rpc = base + "/rest/v1/rpc/cribwise_passport";
const get = (query = "", token?: string) =>
  GET(
    new Request("http://localhost/api/properties/" + id + query, {
      headers: token ? { Authorization: token } : {},
    }),
    context,
  );
const post = (body: string, token = "Bearer test") =>
  POST(
    new Request("http://localhost/api/properties/" + id + "/corrections", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: token } : {}) },
      body,
    }),
    context,
  );
const empty = {
  identity: {
    id,
    level: "dwelling",
    physicalType: "unknown",
    occupancy: "unknown",
    source: "canonical_record",
    verification: "unverified",
    confidence: null,
    freshness: "unknown",
  },
  canonicalId: id,
  history: [],
  offers: [],
  insights: [],
  facts: [],
};
const ref = { id, revision: 1 };
const summary = { ...ref, observedAt: null, retrievedAt: "2026-01-01T00:00:00+00:00", attribute: "epc" };
const fact = {
  ...summary,
  effectiveFrom: null,
  status: "known",
  source: "official",
  value: "B",
  verification: "independently_verified",
  expiresAt: null,
  freshness: "unknown",
  confidence: null,
  dimension: null,
};
const offer = {
  id,
  offerType: "whole_unit",
  priceStatus: "known",
  minorUnits: 100000,
  currency: "GBP",
  basis: "property",
  period: "month",
  source: "advertised",
  bills: "unknown",
  expiresAt: null,
  verification: "unverified",
  confidence: null,
  freshness: "unknown",
};
const full = {
  ...empty,
  identity: { ...empty.identity, physicalType: "flat" },
  history: [summary],
  offers: [offer],
  facts: ["epc", "council_tax", "broadband", "utility_expenses", "neighbourhood"].map((attribute) => ({
    ...fact,
    attribute,
  })),
  insights: [
    {
      id,
      kind: "calculation",
      summary: "Synthetic insight",
      version: "1",
      confidence: null,
      generatedAt: summary.retrievedAt,
      evidence: [ref],
    },
  ],
};
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", base);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-publishable");
});
afterEach(() => vi.unstubAllEnvs());
const reply = (data: unknown, status = 200) =>
  server.use(http.post(rpc, () => HttpResponse.json(data as never, { status })));
test("complete response uses a single caller-scoped RPC without public caching", async () => {
  let calls = 0;
  server.use(
    http.post(rpc, async ({ request }) => {
      calls++;
      expect(request.headers.get("apikey")).toBe("test-publishable");
      expect(request.headers.get("authorization")).toBeNull();
      expect(await request.json()).toMatchObject({ p_id: id, p_section: "passport" });
      return HttpResponse.json(full);
    }),
  );
  const response = await get();
  expect(response.headers.get("cache-control")).toContain("no-store");
  const passport = PropertyPassportSchema.parse(await response.json());
  expect(passport.missing).toEqual([]);
  expect(passport.offers[0].minorUnits).toBe(100000);
  expect(calls).toBe(1);
});
test("incomplete records keep unknown values, disputes and stale evidence visible without private extras", async () => {
  reply({
    ...empty,
    facts: [
      { ...fact, verification: "disputed", freshness: "stale" },
      { ...fact, original: "private note" },
      { ...fact, verification: "withdrawn" },
    ],
  });
  const body = await (await get()).json();
  expect(body.facts).toHaveLength(1);
  expect(body.facts[0]).toMatchObject({
    verification: "disputed",
    freshness: "stale",
    confidence: null,
  });
  expect(body.missing).toContain("rent");
  expect(JSON.stringify(body)).not.toContain("private note");
});
test("private access forwards bearer credentials and missing or inaccessible records return the same 404", async () => {
  server.use(
    http.post(rpc, ({ request }) =>
      HttpResponse.json(request.headers.get("authorization") === "Bearer owner" ? empty : null),
    ),
  );
  expect((await get("", "Bearer owner")).status).toBe(200);
  expect((await get("", "Bearer other")).status).toBe(404);
  expect((await get()).status).toBe(404);
});
test.each(["overview", "history", "evidence", "identity", "offers", "insights"])(
  "bounded %s projection",
  async (section) => {
    reply({ ...full, offers: [offer, offer], insights: [...full.insights, ...full.insights] });
    const data = await (await get("?section=" + section + "&limit=1")).json();
    const facts = ["history", "evidence"].includes(section);
    expect(data.facts).toHaveLength(facts ? 1 : 0);
    expect(data.insights).toHaveLength(section === "insights" ? 1 : 0);
    expect(data.offers).toHaveLength(section === "offers" ? 1 : 0);
    expect(data.nextOffset).toBe(["overview", "identity"].includes(section) ? null : 1);
  },
);
test("invalid identifiers, filters and oversized correction bodies never reach the provider", async () => {
  expect((await GET(new Request(base), { params: Promise.resolve({ propertyId: "bad" }) })).status).toBe(
    400,
  );
  for (const q of ["?section=no", "?offset=-1", "?limit=51", "?limit=1&limit=2", "?owner=me"])
    expect((await get(q)).status).toBe(400);
  expect((await post("{}", "")).status).toBe(401);
  expect((await post("x".repeat(4100))).status).toBe(413);
  for (const body of ["{", "{}", '{"attribute":"epc","note":"x","owner":"me"}'])
    expect((await post(body)).status).toBe(400);
});
test("a correction returns a pending receipt only", async () => {
  server.use(
    http.post(rpc, async ({ request }) => {
      expect(await request.json()).toMatchObject({
        p_section: "corrections",
        p_field: "epc",
        p_note: "Review rating",
      });
      return HttpResponse.json({ submissionId: id, status: "pending" });
    }),
  );
  const result = await post(JSON.stringify({ attribute: "epc", note: " Review rating " }));
  expect(result.status).toBe(202);
  expect(await result.json()).toEqual({ submissionId: id, status: "pending" });
});
test("limits, invalid credentials and outages are sanitised", async () => {
  reply({ limited: true });
  expect((await get()).status).toBe(429);
  reply({ reason: "sensitive" }, 401);
  expect((await get("", "Bearer invalid")).status).toBe(401);
  reply({ reason: "sensitive" }, 500);
  const result = await get();
  expect(result.status).toBe(503);
  expect(await result.text()).not.toContain("sensitive");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  expect((await get()).status).toBe(503);
});
