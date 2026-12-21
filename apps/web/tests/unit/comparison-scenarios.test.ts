import { describe, expect, it } from "vitest";
import { listingCandidate } from "../../lib/comparison-decision";
import {
  compareRankingStability,
  simulateComparisonCandidate,
} from "../../lib/comparison-scenarios";
import type { WeightedPreference } from "../../lib/housing-preferences";

const rentPriority: WeightedPreference[] = [{
  id: "rent",
  field: "weekly_rent",
  desiredValue: 100,
  weight: 2,
  direction: "prefer_less",
  source: "explicit",
}];

describe("comparison scenarios", () => {
  it("calculates household occupancy, utilities, rent and commute as hypothetical values", () => {
    const candidate = listingCandidate({
      id: "home",
      label: "Home",
      weeklyRent: 120,
      commute: "25 min",
    });
    const result = simulateComparisonCandidate(candidate, {
      rentChangeWeekly: 20,
      utilitiesWeekly: 40,
      commuteChangeMinutes: 10,
      occupancy: 2,
    }, [{
      id: "rent-cap",
      field: "weekly_rent",
      operator: "at_most",
      value: 80,
    }], rentPriority);

    expect(result.weeklyCostPerPerson).toBe(90);
    expect(result.monthlyCostPerPersonMinor).toBe(39000);
    expect(result.commuteMinutes).toBe(35);
    expect(result.decision.constraints[0].status).toBe("satisfied");
    expect(result.decision.observations.get("weekly_rent")).toMatchObject({
      value: 7000,
      evidence: [{ reference: "hypothetical-scenario" }],
    });
    expect(candidate.observations.find(item => item.attribute === "weekly_rent")?.value).toBe(12000);
  });

  it("keeps incomplete utility estimates unknown and rejects invalid assumptions", () => {
    const candidate = listingCandidate({ id: "home", label: "Home", weeklyRent: 120 });
    const unknown = simulateComparisonCandidate(candidate, {
      rentChangeWeekly: 0,
      utilitiesWeekly: null,
      commuteChangeMinutes: 0,
      occupancy: 1,
    }, [], rentPriority);
    expect(unknown.weeklyCostPerPerson).toBeNull();
    expect(unknown.decision.observations.get("monthly_cost")?.status).toBe("unknown");
    expect(() => simulateComparisonCandidate(candidate, {
      rentChangeWeekly: 0,
      utilitiesWeekly: -1,
      commuteChangeMinutes: 0,
      occupancy: 1,
    }, [], rentPriority)).toThrow("Scenario inputs are outside supported limits.");
  });

  it("measures pairwise agreement against a rent-only baseline without changing suitability", () => {
    const expensivePreferred = listingCandidate({ id: "expensive", label: "Expensive", weeklyRent: 130 });
    const cheap = listingCandidate({ id: "cheap", label: "Cheap", weeklyRent: 100 });
    const first = simulateComparisonCandidate(expensivePreferred, {
      rentChangeWeekly: 0, utilitiesWeekly: 0, commuteChangeMinutes: 0, occupancy: 1,
    }, [], [{ ...rentPriority[0], desiredValue: 200, direction: "prefer_more" }]).decision;
    const second = simulateComparisonCandidate(cheap, {
      rentChangeWeekly: 0, utilitiesWeekly: 0, commuteChangeMinutes: 0, occupancy: 1,
    }, [], [{ ...rentPriority[0], desiredValue: 200, direction: "prefer_more" }]).decision;
    const comparison = compareRankingStability(
      [first, second],
      new Map([["expensive", 130], ["cheap", 100]]),
    );
    expect(first.suitabilityScore).toBeGreaterThan(second.suitabilityScore!);
    expect(comparison).toEqual({ comparablePairs: 1, agreeingPairs: 0, agreementPercent: 0 });
  });
});
