import { expect, test } from "vitest";
import { total, money, examples } from "@/app/flat-demo";
import { weeklyTotal } from "@/app/compare/comparison-insight";
import { contractRent } from "@/app/my-comparisons/comparison-table";
import { normalizePreferences } from "@/app/onboarding/preferences";
import { normalizeLocalComparisons } from "@/lib/local-comparisons";
import { extractListing } from "@/lib/server/extract-listing";
import { isQuestion } from "@/lib/comparison-question";
import { comparison, draft, html, mill, oak, url } from "../fixtures";

test("KW-101 weekly and contract winners differ", () => {
  expect(examples.slice(0, 2).map(weeklyTotal)).toEqual([142, 146]);
  expect([weeklyTotal(oak), total(oak), weeklyTotal(mill), total(mill)]).toEqual([142, 7242, 146, 6424]);
  expect([
    weeklyTotal(mill) - weeklyTotal(oak),
    total(oak) - total(mill),
    oak.weeks - mill.weeks,
  ]).toEqual([4, 818, 7]);
  expect(total({ ...oak, deposit: null })).toBe(7242);
});

test("round each cost before summing and retain pence", () => {
  const house = { ...oak, rent: 100.124, bills: 1.124, weeks: 2 };
  expect(weeklyTotal(house)).toBe(101.24);
  expect(total(house)).toBe(202.48);
  expect([money(142), money(142.01), money(7242)]).toEqual(["£142", "£142.01", "£7,242"]);
});

test("private rent excludes extra bills and requires both factors", () => {
  const option = comparison.options[1];
  expect(contractRent(option)).toBe(5632);
  expect(contractRent({ ...option, weeklyRent: null })).toBeNull();
  expect(contractRent({ ...option, contractWeeks: null })).toBeNull();
});

test("invalid records are dropped, invalid amounts remain unknown", () => {
  const bad = {
    name: "Room",
    weeklyRent: NaN,
    deposit: -1,
    contractWeeks: 105,
    commuteMinutes: 241,
    bills: "maybe",
  };
  const result = normalizeLocalComparisons([
    null,
    { ...draft, options: [bad] },
    { ...draft, options: [bad, {}] },
    { ...draft, options: [bad, { name: "Free", weeklyRent: 0, deposit: 0 }] },
  ]);
  expect(result).toHaveLength(1);
  expect(result[0].options[0]).toMatchObject({
    weeklyRent: null,
    deposit: null,
    contractWeeks: null,
    commuteMinutes: null,
    bills: "unknown",
  });
  expect(result[0].options[1]).toMatchObject({ weeklyRent: 0, deposit: 0 });
});

test("comparison history preserves versioned snapshots and rejects malformed snapshots", () => {
  const snapshot = {
    id: "snapshot-1",
    createdAt: "2026-12-20T12:00:00.000Z",
    profileId: "profile-1",
    profileVersion: 3,
    engineVersion: "comparison-decision-v1",
    normalisationVersion: "housing-normalisation-v1",
    evidenceReferences: ["fixture:A", "fixture:B"],
    tradeoffDecision: "insufficient_evidence",
    nonDominatedIds: ["fixture:A", "fixture:B"],
    results: ["fixture:A", "fixture:B"].map((candidateId, index) => ({
      candidateId,
      label: index ? "The Mill" : "Oak House",
      suitabilityScore: null,
      constraints: [],
      evidenceCoverage: {
        covered: 1,
        relevant: 5,
        missing: ["monthly_cost"],
        conflicting: [],
        stale: [],
      },
    })),
    scenario: {
      version: "comparison-scenario-v1",
      assumptions: ["fixture:A", "fixture:B"].map(candidateId => ({
        candidateId,
        rentChangeWeekly: 0,
        utilitiesWeekly: null,
        commuteChangeMinutes: 0,
        occupancy: 1,
        weeklyCostPerPerson: null,
        monthlyCostPerPersonMinor: null,
        commuteMinutes: null,
        suitabilityScore: null,
      })),
      priorityWeights: [{ preferenceId: "rent", weight: 4 }],
      tradeoffDecision: "insufficient_evidence",
    },
  };
  expect(normalizeLocalComparisons([{ ...draft, history: [snapshot] }])[0].history)
    .toMatchObject([{ profileVersion: 3, engineVersion: "comparison-decision-v1" }]);
  expect(normalizeLocalComparisons([{ ...draft, history: [{ ...snapshot, profileVersion: -1 }] }]))
    .toEqual([]);
});

test.each([
  [79, 130],
  [80, 80],
  [500, 500],
  [501, 130],
  [142.5, 130],
])("budget %s normalizes to %s", (budget, expected) => {
  expect(normalizePreferences({ budget })?.budget).toBe(expected);
});

test("extract metadata, source-relative photo and visible price", () => {
  expect(extractListing(html, url)).toMatchObject({
    name: "Oak House",
    area: "Manchester",
    weeklyRent: 142,
    bills: "included",
    deposit: 250,
    contractWeeks: 51,
    roomType: "Studio",
    images: ["https://fixture.example/oak.jpg"],
  });
});
test.each(["From £142 pw", "£142 pw or £152 pw", "£500 per month", ""])(
  "leave ambiguous or absent price blank: %s",
  (text) => {
    expect(extractListing("<main>" + text + "</main>").weeklyRent).toBeUndefined();
  },
);
test.each([null, -1, 0, 145, 200000, 200001, Infinity, NaN, "145", undefined])(
  "validate weekly limit %s",
  (weeklyLimit) => {
    expect(isQuestion({ topic: "weekly", weeklyLimit })).toBe(
      [null, 0, 145, 200000].includes(weeklyLimit as number),
    );
  },
);
test("unsupported is a known outcome, invented topics are rejected", () => {
  expect(isQuestion({ topic: "unsupported", weeklyLimit: null })).toBe(true);
  expect(isQuestion({ topic: "monthly", weeklyLimit: null })).toBe(false);
});
