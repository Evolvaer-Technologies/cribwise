import { describe, expect, it } from "vitest";
import {
  calculateTrueCost,
  estimateCommute,
  PassportFactSchema,
} from "@evolvaer/contracts";
import {
  analyzeTradeoffs,
  communityObservations,
  comparisonObservation,
  evaluateCandidate,
  listingCandidate,
  locationObservations,
  trueCostObservations,
} from "../../lib/comparison-decision";
import type { ComparisonCandidate, ComparisonEvidence } from "../../lib/comparison-decision";
import type { HardConstraint, WeightedPreference } from "../../lib/housing-preferences";

const currentListingEvidence: ComparisonEvidence[] = [{
  source: "listing",
  verification: "unverified",
  freshness: "current",
  observedAt: "2026-01-01T00:00:00.000Z",
  reference: "listing-a",
}];

const preferences: WeightedPreference[] = [
  { id: "rent", field: "weekly_rent", desiredValue: 150, weight: 3, direction: "prefer_less", source: "explicit" },
  { id: "beds", field: "bedrooms", desiredValue: 2, weight: 2, direction: "match", source: "explicit" },
  { id: "area", field: "area", desiredValue: "LEEDS", weight: 1, direction: "match", source: "explicit" },
];

describe("deterministic comparison decision engine", () => {
  it("normalises listing units, scores each known criterion, and leaves missing data out of the denominator", () => {
    const candidate = listingCandidate({
      id: "home-a",
      label: "Home A",
      area: "Leeds",
      weeklyRent: 120,
      contractWeeks: 44,
      billsPerWeek: 0,
      bedrooms: 2,
    });
    const decision = evaluateCandidate(candidate, [
      { id: "area", field: "area", operator: "equals", value: "LEEDS" },
    ], preferences);
    expect(decision.engineVersion).toBe("comparison-decision-v1");
    expect(decision.normalisationVersion).toBe("housing-normalisation-v1");
    expect(decision.suitabilityScore).toBe(100);
    expect(decision.criterionContributions.map(item => [item.field, item.value, item.score])).toEqual([
      ["weekly_rent", 120, 1],
      ["bedrooms", 2, 1],
      ["area", "leeds", 1],
    ]);
    expect(decision.unknownPreferenceCount).toBe(0);
    expect(decision.evidenceCoverage.stale).toEqual([]);
    expect(decision.constraints[0].status).toBe("satisfied");
  });

  it("reports mandatory outcomes independently and preserves unknown, conflicting, stale and not-applicable states", () => {
    const candidate: ComparisonCandidate = {
      id: "building-a",
      label: "Building A",
      level: "building",
      observations: [
        comparisonObservation("weekly_rent", 12000, "known", "GBP_minor/week", currentListingEvidence),
        comparisonObservation("area", "Leeds", "known", "", [{
          ...currentListingEvidence[0], freshness: "stale",
        }]),
        comparisonObservation("area", "York", "known", "", currentListingEvidence),
        comparisonObservation("bedrooms", null, "unknown", "bedrooms", currentListingEvidence),
      ],
    };
    const constraints: HardConstraint[] = [
      { id: "rent-cap", field: "weekly_rent", operator: "at_most", value: 130 },
      { id: "area", field: "area", operator: "equals", value: "Leeds" },
      { id: "bedrooms", field: "bedrooms", operator: "at_least", value: 2 },
    ];
    const decision = evaluateCandidate(candidate, constraints, preferences);
    expect(decision.constraints.map(item => [item.field, item.status, item.evidenceStatus])).toEqual([
      ["weekly_rent", "satisfied", "known"],
      ["area", "unknown", "conflicting"],
      ["bedrooms", "not_applicable", "not_applicable"],
    ]);
    expect(decision.evidenceCoverage.conflicting).toContain("area");
    expect(decision.verificationQuestions.some(item => item.attribute === "area" &&
      item.status === "conflicting")).toBe(true);
    expect(decision.suitabilityScore).toBe(100);
    expect(decision.unknownPreferenceCount).toBe(1);
    expect(decision.notApplicablePreferenceCount).toBe(1);
    expect(decision.errors).toEqual([]);
  });

  it("does not produce a score for a zero-weight or otherwise invalid preference set", () => {
    const decision = evaluateCandidate(listingCandidate({
      id: "home-a", label: "Home A", weeklyRent: 120,
    }), [], [{
      id: "invalid-weight",
      field: "weekly_rent",
      desiredValue: 150,
      weight: 0,
      direction: "prefer_less",
      source: "explicit",
    }]);
    expect(decision.suitabilityScore).toBeNull();
    expect(decision.errors).toContain("Weighted preference 1 is invalid.");
  });

  it("normalises True Cost and measured area units before scoring typed preferences", () => {
    const candidate: ComparisonCandidate = {
      id: "priced-home",
      label: "Priced home",
      level: "offer",
      observations: [
        comparisonObservation("monthly_cost", 150000, "known", "GBP_minor/month", currentListingEvidence),
        comparisonObservation("floor_area", 1000, "known", "ft2", currentListingEvidence),
      ],
    };
    const decision = evaluateCandidate(candidate, [], [
      { id: "monthly", field: "monthly_cost", desiredValue: 1600, weight: 4, direction: "prefer_less", source: "explicit" },
      { id: "space", field: "floor_area", desiredValue: 90, weight: 2, direction: "prefer_more", source: "explicit" },
    ]);
    expect(decision.suitabilityScore).toBe(100);
    expect(decision.criterionContributions.map(item => item.value)).toEqual([1500, 92.90304]);
  });

  it("does not compare incompatible currencies or let them create a ranking", () => {
    const candidate: ComparisonCandidate = {
      id: "foreign-priced-home",
      label: "Foreign-priced home",
      level: "offer",
      observations: [
        comparisonObservation("monthly_cost", 150000, "known", "USD_minor/month", currentListingEvidence),
      ],
    };
    const decision = evaluateCandidate(candidate, [], [{
      id: "monthly",
      field: "monthly_cost",
      desiredValue: 1600,
      weight: 4,
      direction: "prefer_less",
      source: "explicit",
    }]);
    expect(decision.suitabilityScore).toBeNull();
    expect(decision.unknownPreferenceCount).toBe(1);
    expect(decision.evidenceCoverage.missing).toContain("monthly_cost");
  });

  it("reports trade-offs and avoids a single winner when objectives conflict or are incomplete", () => {
    const candidate = (id: string, rent: number, commute: number | null): ComparisonCandidate => ({
      id,
      label: id,
      level: "offer",
      observations: [
        comparisonObservation("weekly_rent", rent, "known", "GBP_minor/week", currentListingEvidence),
        comparisonObservation("commute_minutes", commute, commute === null ? "unknown" : "known",
          "minutes", currentListingEvidence),
      ],
    });
    const first = evaluateCandidate(candidate("cheap-slow", 10000, 50), [], []);
    const second = evaluateCandidate(candidate("dear-fast", 15000, 20), [], []);
    const tradeoff = analyzeTradeoffs([first, second], []);
    expect(tradeoff.objectiveAttributes).toContain("weekly_rent");
    expect(tradeoff.nonDominatedIds).toEqual(["cheap-slow", "dear-fast"]);
    expect(tradeoff.decision).toBe("tradeoff");
    expect(tradeoff.leaderId).toBeNull();

    const incomplete = analyzeTradeoffs([
      first,
      evaluateCandidate(candidate("unknown-route", 12000, null), [], []),
    ], []);
    expect(incomplete.nonDominatedIds).toEqual(["cheap-slow", "unknown-route"]);
    expect(incomplete.decision).toBe("insufficient_evidence");
  });

  it("recognises a strict Pareto leader only when all candidates are comparable", () => {
    const make = (id: string, rent: number, commute: number) => evaluateCandidate({
      id,
      label: id,
      level: "offer",
      observations: [
        comparisonObservation("weekly_rent", rent, "known", "GBP_minor/week", currentListingEvidence),
        comparisonObservation("commute_minutes", commute, "known", "minutes", currentListingEvidence),
      ],
    }, [], []);
    const result = analyzeTradeoffs([
      make("leader", 10000, 20),
      make("other", 12000, 30),
    ], []);
    expect(result.decision).toBe("clear_leader");
    expect(result.leaderId).toBe("leader");
    expect(result.nonDominatedIds).toEqual(["leader"]);
  });

  it("adapts True Cost and Location Intelligence outputs without inventing unknown totals", () => {
    const cost = calculateTrueCost({
      currency: "GBP",
      inventoryComplete: true,
      rent: {
        period: "week",
        amount: { status: "known", value: { currency: "GBP", minorUnits: 12000 } },
        source: "confirmed",
        basis: "person",
        bills: { status: "included" },
      },
      counts: { people: 1 },
      expenses: [],
    });
    const costs = trueCostObservations(cost);
    expect(costs.find(item => item.attribute === "monthly_cost")).toMatchObject({
      status: "known",
      unit: "GBP_minor/month",
    });
    expect(costs.find(item => item.attribute === "upfront_cost")?.status).toBe("unknown");

    const journey = estimateCommute({
      weekOf: "2026-01-05",
      currency: "GBP",
      destinations: [{
        kind: "work",
        days: [1, 2, 3, 4, 5],
        weeksPerYear: 40,
        start: "09:00",
        end: "17:00",
        outbound: { modes: ["walk"], minutes: 20, transfers: 0, charges: [] },
        return: { modes: ["walk"], minutes: 20, transfers: 0, charges: [] },
      }],
    });
    expect(locationObservations(journey).find(item => item.attribute === "annual_travel_minutes"))
      .toMatchObject({ status: "known", value: 8000, unit: "minutes/year" });
  });

  it("uses community observations as evidence only, never as an organic ranking penalty", () => {
    const fact = PassportFactSchema.parse({
      id: "00000000-0000-4000-8000-000000000001",
      revision: 1,
      attribute: "community",
      observedAt: null,
      retrievedAt: "2026-01-01T00:00:00.000Z",
      effectiveFrom: null,
      status: "known",
      source: "community",
      value: "A resident observation",
      verification: "corroborated",
      freshness: "current",
      expiresAt: null,
      confidence: null,
      dimension: null,
    });
    const shared = listingCandidate({
      id: "with-community",
      label: "With community evidence",
      weeklyRent: 120,
      observations: communityObservations([fact]),
    });
    const none = listingCandidate({
      id: "without-community",
      label: "Without community evidence",
      weeklyRent: 120,
    });
    const withReports = evaluateCandidate(shared, [], preferences.slice(0, 1));
    const withoutReports = evaluateCandidate(none, [], preferences.slice(0, 1));
    expect(shared.observations.find(item => item.attribute === "community_evidence")?.evidence[0].source)
      .toBe("community");
    expect(withReports.suitabilityScore).toBe(withoutReports.suitabilityScore);
    expect(withReports.criterionContributions).toEqual(withoutReports.criterionContributions);
  });
});
