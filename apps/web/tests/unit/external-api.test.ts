import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, HEAD } from "@/app/api/v1/rents/route";
import { GET as single } from "@/app/api/v1/rents/[reference]/route";
import { apiRentPage, apiRentResponse } from "@evolvaer/contracts";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/commerce/context", () => ({ commerceServiceClient: () => ({ rpc }) }));
const secret = "kw_live_" + "f".repeat(64);
const id = randomUUID();
const reference = randomUUID();
const lease = randomUUID();
const request = (suffix = "", authorization = "Bearer " + secret) =>
  new Request("https://api.example.test/api/v1/rents" + suffix, {
    headers: { authorization, "idempotency-key": id },
  });
const row = {
  reference, area: "Manchester", weeklyMinor: 12000, basis: "room",
  evidence: {
    source: "Example", observedAt: "2025-01-01T00:00:00Z", validUntil: "2099-01-01T00:00:00Z",
    attribution: "Example data", retentionSeconds: 0, redistribution: true, display: true, commercialProcessing: true,
  },
};
function respond(data: unknown) {
  rpc.mockReturnValueOnce({ abortSignal: async () => ({ data, error: null }) });
}

describe("v1 rent gateway", () => {
  beforeEach(() => { vi.stubEnv("KRIBWISE_EXTERNAL_API_ENABLED", "true"); });
  afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); });

  it("fails closed before database access", async () => {
    expect(HEAD().status).toBe(405);
    expect((await GET(request("", "Bearer invalid"))).status).toBe(401);
    for (const query of ["?limit=21", "?limit=1&limit=2", "?after=x", "?profileId=abc"])
      expect((await GET(request(query))).status).toBe(400);
    vi.stubEnv("KRIBWISE_EXTERNAL_API_ENABLED", "false");
    expect((await GET(request())).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("paginates derived rent using only attributed projections", async () => {
    respond({ lease, units: 2, rows: [row, { ...row, reference: randomUUID() }] });
    respond(true);
    const response = await GET(request("?limit=1"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const page = apiRentPage.parse(await response.json());
    expect(page.next).toBe(reference);
    expect(page.data).toHaveLength(1);
    expect(page.data[0]).toMatchObject({ monthlyMinor: 52000, annualMinor: 624000, evidence: [row.evidence] });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(secret);
    expect(rpc.mock.calls[0][1].p_digest).toMatch(/^[a-f0-9]{64}$/);
    expect(rpc.mock.calls[1][1]).toEqual({ p_lease: lease, p_success: true });
  });

  it("validates single results and passes the reference to the authorisation boundary", async () => {
    respond({ lease, units: 1, rows: [row] });
    respond(true);
    const response = await single(request("/" + reference), { params: Promise.resolve({ reference }) });
    expect(apiRentResponse.parse(await response.json()).data.reference).toBe(reference);
    expect(rpc.mock.calls[0][1].p_reference).toBe(reference);
  });

  it.each([
    { ...row, privateNote: "must never leave" },
    { ...row, evidence: { ...row.evidence, commercialProcessing: false } },
    { ...row, evidence: { ...row.evidence, validUntil: "2020-01-01T00:00:00Z" } },
  ])("releases failed calculations without disclosing data", async invalid => {
    respond({ lease, units: 2, rows: [invalid] });
    respond(false);
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ version: "v1", error: "unavailable" });
    expect(rpc.mock.calls[1][1].p_success).toBe(false);
  });

  it("withholds results when final authorisation fails", async () => {
    respond({ lease, units: 2, rows: [row] });
    respond(false);
    expect((await GET(request())).status).toBe(503);
  });
  it.each([["duplicate", 409], ["quota_exceeded", 429], ["forbidden", 403], ["not_found", 404]])(
    "maps %s without billing", async (error, status) => {
      respond({ error });
      expect((await GET(request())).status).toBe(status);
      expect(rpc).toHaveBeenCalledTimes(1);
    });
});
