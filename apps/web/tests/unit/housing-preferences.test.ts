import { describe, expect, test } from "vitest";
import {
  evaluateHardConstraints,
  evaluateWeightedPreferences,
  validateHousingPreferences,
} from "../../lib/housing-preferences";

describe("housing preference validation", () => {
  test("accepts independent constraints and weights while preserving provenance", () => {
    const result = validateHousingPreferences(
      [{ id: "rent-cap", field: "weekly_rent", operator: "at_most", value: 180 }],
      [{
        id: "space",
        field: "bedrooms",
        desiredValue: 2,
        weight: 4,
        direction: "prefer_more",
        acceptableRange: { min: 1, max: 3 },
        source: "explicit",
      }],
    );
    expect(result.ok).toBe(true);
    expect(result.weightedPreferences[0].source).toBe("explicit");
  });

  test("rejects contradictory mandatory requirements", () => {
    const result = validateHousingPreferences([
      { id: "min", field: "bedrooms", operator: "at_least", value: 3 },
      { id: "max", field: "bedrooms", operator: "at_most", value: 2 },
    ], []);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("Bedrooms has contradictory ranges.");
  });

  test.each([0, 6, 1.5, "high"])("rejects invalid importance weight %s", weight => {
    const result = validateHousingPreferences([], [{
      id: "rent", field: "weekly_rent", desiredValue: 150, weight,
      direction: "prefer_less", source: "explicit",
    }]);
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toBe("Weighted preference 1 is invalid.");
  });
});

describe("deterministic preference evaluation", () => {
  test("distinguishes satisfied, violated, unknown and not-applicable hard constraints", () => {
    const { hardConstraints } = validateHousingPreferences([
      { id: "rent", field: "weekly_rent", operator: "at_most", value: 180 },
      { id: "pets", field: "pets_allowed", operator: "equals", value: true },
      { id: "access", field: "step_free_access", operator: "equals", value: true },
      { id: "beds", field: "bedrooms", operator: "at_least", value: 2 },
    ], []);
    expect(evaluateHardConstraints(hardConstraints, {
      weekly_rent: 165,
      pets_allowed: false,
      step_free_access: { state: "not_applicable" },
    })).toEqual([
      { id: "rent", field: "weekly_rent", status: "satisfied" },
      { id: "pets", field: "pets_allowed", status: "violated" },
      { id: "access", field: "step_free_access", status: "not_applicable" },
      { id: "beds", field: "bedrooms", status: "unknown" },
    ]);
  });

  test("scores only known weighted values and reports explicit/inferred counts", () => {
    const { weightedPreferences } = validateHousingPreferences([], [
      { id: "rent", field: "weekly_rent", desiredValue: 150, weight: 3, direction: "prefer_less", source: "explicit" },
      { id: "beds", field: "bedrooms", desiredValue: 2, weight: 2, direction: "prefer_more", source: "inferred" },
    ]);
    expect(evaluateWeightedPreferences(weightedPreferences, { weekly_rent: 140 }))
      .toEqual({ score: 1, explicitCount: 1, inferredCount: 0 });
    expect(evaluateWeightedPreferences(weightedPreferences, {}))
      .toEqual({ score: null, explicitCount: 0, inferredCount: 0 });
  });
});
