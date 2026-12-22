import { describe, expect, it, vi } from "vitest";
import { assessLeg, matchShift } from "../../lib/server/relocation";

const at = "2027-01-12T09:00:00Z";
const now = Date.parse("2027-01-11T12:00:00Z");
const journey = {
  providerId: "rail", status: "available", modes: ["transit"],
  departureAt: "2027-01-12T08:15:00Z", arrivalAt: at, transfers: 0, walkingMinutes: 5,
  fareStatus: "unknown", fareMinor: null, currency: null, sourceReference: "schedule-1",
};
const sample = { journey, kind: "scheduled", observedAt: "2027-01-11T11:00:00Z",
  validUntil: "2027-01-13T00:00:00Z" };

describe("shift evidence", () => {
  it("checks arrival and departure independently, including exact boundaries", () => {
    expect(assessLeg(sample, "rail", at, true, now)?.fits).toBe(true);
    expect(assessLeg(sample, "rail", at, false, now)?.fits).toBe(false);
    expect(assessLeg(sample, "rail", journey.departureAt, false, now)?.fits).toBe(true);
    expect(assessLeg({ ...sample, kind: "estimated" }, "rail", at, true, now)?.kind).toBe("estimated");
  });
  it("fails closed on expired, untraceable or mismatched routes", () => {
    expect(assessLeg(sample, "bus", at, true, now)).toBeNull();
    expect(assessLeg({ ...sample, validUntil: at.replace("09:", "08:") }, "rail", at, true, now)).toBeNull();
    expect(assessLeg({ ...sample, journey: { ...journey, sourceReference: null } }, "rail", at, true, now)).toBeNull();
  });
});

it("asks for both directions and never upgrades an estimated return to verified", async () => {
  vi.stubEnv("RELOCATION_TRANSPORT_URL", "https://example.invalid/journey");
  vi.stubEnv("RELOCATION_TRANSPORT_PROVIDER", "rail");
  vi.stubEnv("RELOCATION_TRANSPORT_TOKEN", "test");
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const leaveAfter = "2027-01-12T17:00:00Z";
  const returning = { ...sample, kind: "estimated", journey: { ...journey, departureAt: leaveAfter,
    arrivalAt: "2027-01-12T18:00:00Z" } };
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json(sample)).mockResolvedValueOnce(Response.json(returning));
  vi.stubGlobal("fetch", fetcher);
  try {
    const signal = new AbortController().signal;
    expect(await matchShift("Home", {countryCode:"FR",destination:"Office",arriveBy:at,leaveAfter},signal)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    const result = await matchShift("Home", { countryCode:"GB", destination: "Office", arriveBy: at, leaveAfter },
      new AbortController().signal);
    expect(result?.status).toBe("Estimated");
    expect(result?.returning?.fits).toBe(true);
    expect(fetcher.mock.calls.map(call => JSON.parse(call[1].body))).toEqual([
      { origin: "Home", destination: "Office", arrivalAt: at },
      { origin: "Office", destination: "Home", departureAt: leaveAfter },
    ]);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
