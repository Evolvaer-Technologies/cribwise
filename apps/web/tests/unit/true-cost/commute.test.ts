import { it, expect } from "vitest";
import { estimateCommute, type CommuteJourney, type CommutePlan } from "@evolvaer/contracts";
const amount = (minorUnits: number) => ({ currency: "GBP", minorUnits });
const passId = "00000000-0000-4000-8000-000000000607";
const source = "user_entered" as const;
const walk: CommuteJourney = { modes: ["walk"], minutes: 10, transfers: 0, charges: [] };
const transit: CommuteJourney = {
  modes: ["walk", "transit"],
  minutes: 35,
  transfers: 1,
  charges: [{ kind: "fare", amount: amount(275), source }],
  timetable: { source, weekly: { "7": ["21:20"], "1": ["06:25"] } },
};
const visit: CommutePlan["destinations"][number] = {
  days: [7],
  weeksPerYear: 40,
  kind: "work",
  start: "22:00",
  end: "06:00",
  outbound: transit,
  return: transit,
};
const plan: CommutePlan = { weekOf: "2026-01-05", currency: "GBP", destinations: [visit] };
const run = (patch: Partial<typeof visit>) =>
  estimateCommute({ ...plan, destinations: [{ ...visit, ...patch }] });

it("checks next Monday after a Sunday night shift, including waiting and transfers", () => {
  const result = run({});
  expect(result.availability).toBe("available");
  expect(result.trips.map((t) => t.wait)).toEqual([5, 25]);
  expect(result.annualTravelMinutes).toBe(2800);
  expect(result.annualWaitingMinutes).toBe(1200);
  expect(result.annualTransfers).toBe(80);
  expect(result.annual).toEqual(amount(22000));
  expect(result.monthly).toEqual(amount(1833));
  expect(JSON.stringify(result)).not.toMatch(/06:00|22:00|2026-01|21:20/);
});
it("prefers dated exceptions and never reuses daytime service overnight", () => {
  const result = run({
    return: { ...transit, timetable: { ...transit.timetable!, dates: { "2026-01-12": [] } } },
  });
  expect(result.trips[1].status).toBe("unavailable");
  expect(result.annualWaitingMinutes).toBeNull();
  expect(
    run({ return: { ...transit, timetable: { source, weekly: { "1": ["09:00"] } } } }).availability,
  ).toBe("impractical");
  expect(
    run({ return: { ...transit, timetable: { source, weekly: { "7": ["06:00"] } } } }).availability,
  ).toBe("unknown");
});
it("checks previous-day departures and overnight waiting windows", () => {
  const result = run({
    days: [1],
    start: "00:20",
    end: "23:55",
    outbound: { ...transit, timetable: { source, dates: { "2026-01-04": ["23:40"] } } },
    return: { ...transit, timetable: { source, weekly: { "2": ["00:10"] } } },
  });
  expect(result.trips.map((t) => t.wait)).toEqual([5, 15]);
});
it("combines hybrid visits, two workplaces, school, university and other destinations", () => {
  const drive: CommuteJourney = {
    modes: ["drive"],
    minutes: 30,
    transfers: 0,
    charges: [
      { kind: "fuel", source: "provider_estimate", amount: amount(200) },
      { kind: "parking", source, amount: amount(300) },
      { kind: "toll", source, amount: amount(50) },
      { kind: "other", source, amount: amount(10) },
    ],
  };
  const result = estimateCommute({
    ...plan,
    destinations: [
      visit,
      {
        ...visit,
        days: [1, 3],
        weeksPerYear: 10,
        outbound: drive,
        return: { ...walk, modes: ["cycle"] },
      },
      ...(["school", "university", "other"] as const).map((kind, i) => ({
        ...visit,
        kind,
        days: [i + 4],
        weeksPerYear: 1,
        outbound: walk,
        return: walk,
      })),
    ],
  });
  expect(result.annual).toEqual(amount(33200));
  expect(result.annualTravelMinutes).toBe(3660);
  expect(result.annualCharges.find((c) => c.kind === "fuel")).toMatchObject({
    amount: amount(4000),
    source: "provider_estimate",
  });
  expect(result.uncertainty).toContain("Includes provider estimates");
});
it("counts a pass once across directions and destinations, rejecting duplicate fare coverage", () => {
  const pass = {
    kind: "pass" as const,
    period: "month" as const,
    amount: amount(5010),
    source,
    id: passId,
  };
  const covered = { ...transit, passId, charges: [] };
  const p = {
    ...plan,
    recurring: [pass],
    destinations: [
      { ...visit, outbound: covered, return: covered },
      { ...visit, days: [3], outbound: covered, return: walk },
    ],
  };
  expect(estimateCommute(p).annual).toEqual(amount(60120));
  expect(() => estimateCommute({ ...p, recurring: [pass, pass] })).toThrow();
  expect(() =>
    estimateCommute({ ...p, destinations: [{ ...visit, outbound: { ...transit, passId } }] }),
  ).toThrow();
});
it("separates unknown costs, missing durations and remote weeks from explicit zero", () => {
  expect(run({ outbound: { ...transit, charges: null } }).annual).toBeNull();
  expect(run({ outbound: { ...transit, minutes: null, transfers: null } })).toMatchObject({
    annualTravelMinutes: null,
    annualTransfers: null,
    availability: "unknown",
  });
  expect(run({ weeksPerYear: 0 })).toMatchObject({ annual: amount(0), annualTravelMinutes: 0 });
  expect(run({ outbound: walk, return: walk }).annual).toEqual(amount(0));
  expect(() => run({ days: [1, 1] })).toThrow();
  expect(() => run({ start: "25:00" })).toThrow();
});
