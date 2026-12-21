import { describe, expect, test } from "vitest";
import {
  assessFinancialPreferences,
  evaluatePreferenceOutcomes,
  suggestHousingPreferences,
  type HousingFeedbackEvent,
} from "../../lib/housing-intelligence";
import { emptyFinancialPreferences, normaliseHousingProfile } from "../../lib/housing-preferences";

const profile = {
  id: "guest-profile",
  name: "Night shift",
  householdType: "professional",
  weeklyBudget: null,
  preferredAreas: [],
  hardConstraints: [],
  weightedPreferences: [],
  destinationPreferences: [{
    id: "destination-1",
    locationId: "00000000-0000-4000-8000-000000000001",
    locationLabel: "Central Manchester",
    locationPrecision: "locality",
    kind: "work",
    daysOfWeek: [1, 3, 5],
    weeksPerYear: 46,
    arrivalBy: "22:00",
    departureAfter: "06:00",
    overnight: true,
  }],
  financialPreferences: emptyFinancialPreferences,
  recommendationsEnabled: true,
  feedbackProcessingAllowed: false,
  onboardingCompleted: true,
  isDefault: true,
  version: 1,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function event(
  eventType: HousingFeedbackEvent["eventType"],
  listingId: string,
  patch: Partial<HousingFeedbackEvent> = {},
): HousingFeedbackEvent {
  return {
    eventType,
    listingId,
    reason: null,
    observedWeeklyRentMinor: null,
    observedArea: null,
    useful: null,
    suggestionKey: null,
    ...patch,
  };
}

describe("private schedule and finance profile validation", () => {
  test("accepts canonical destinations with weekly and overnight schedules", () => {
    expect(normaliseHousingProfile(profile)?.destinationPreferences[0]).toMatchObject({
      locationId: profile.destinationPreferences[0].locationId,
      daysOfWeek: [1, 3, 5],
      arrivalBy: "22:00",
      departureAfter: "06:00",
      overnight: true,
    });
  });

  test("rejects contradictory financial buffers and malformed schedules", () => {
    expect(normaliseHousingProfile({
      ...profile,
      financialPreferences: {
        ...emptyFinancialPreferences,
        maximumMonthlyExpenditureMinor: 100000,
        monthlyBufferMinor: 120000,
      },
    })).toBeNull();
    expect(normaliseHousingProfile({
      ...profile,
      destinationPreferences: [{
        ...profile.destinationPreferences[0],
        daysOfWeek: [1, 1],
      }],
    })).toBeNull();
    expect(normaliseHousingProfile({
      ...profile,
      destinationPreferences: [{
        ...profile.destinationPreferences[0],
        overnight: false,
      }],
    })).toBeNull();
  });
});

describe("explainable private suggestions", () => {
  test("uses repeated distinct shortlist and rejection evidence only", () => {
    const events = [
      event("shortlist_add", "home-1", { observedArea: "Leeds" }),
      event("shortlist_add", "home-1", { observedArea: "Leeds" }),
      event("shortlist_add", "home-2", { observedArea: "Leeds" }),
      event("shortlist_add", "home-3", { observedArea: "Leeds" }),
      event("recommendation_rejection", "rent-1", {
        reason: "too_expensive",
        observedWeeklyRentMinor: 18000,
      }),
      event("recommendation_rejection", "rent-2", {
        reason: "too_expensive",
        observedWeeklyRentMinor: 20000,
      }),
      event("recommendation_rejection", "rent-3", {
        reason: "too_expensive",
        observedWeeklyRentMinor: 22000,
      }),
      event("recommendation_rejection", "rent-3", {
        reason: "too_expensive",
        observedWeeklyRentMinor: 22000,
      }),
    ];
    const suggestions = suggestHousingPreferences(events, []);
    expect(suggestions.map(item => item.key)).toEqual([
      "area:leeds",
      "weekly-rent:repeated-expensive-rejections",
    ]);
    expect(suggestions[0].preference).toMatchObject({ field: "area", desiredValue: "Leeds", source: "inferred" });
    expect(suggestions[1].preference).toMatchObject({ field: "weekly_rent", desiredValue: 200, source: "inferred" });
    expect(suggestHousingPreferences(events, [suggestions[0].preference])).toHaveLength(1);
    expect(suggestHousingPreferences(events.slice(0, 3), [])).toHaveLength(0);
  });

  test("requires confirmation events as separate measurements and compares adaptive to explicit baseline", () => {
    expect(evaluatePreferenceOutcomes({
      suggestionEvents: { accepted: 2, dismissed: 1 },
      usefulnessEvents: { useful: 3, notUseful: 1 },
      constraints: { satisfied: 6, violated: 2, unknown: 4 },
      rankingComparisons: [
        { explicitBaselineRank: 1, adaptiveRank: 2, adaptiveChoiceUseful: true, baselineChoiceUseful: false },
        { explicitBaselineRank: 3, adaptiveRank: 3, adaptiveChoiceUseful: false, baselineChoiceUseful: true },
      ],
    })).toEqual({
      suggestionAcceptanceRate: 2 / 3,
      recommendationUsefulnessRate: 3 / 4,
      constraintSatisfactionRate: 0.75,
      unknownConstraintCount: 4,
      rankingStability: 5 / 6,
      explicitBaselineUsefulRate: 0.5,
      adaptiveUsefulRate: 0.5,
    });
  });

  test("keeps all-in financial status unknown while cost inputs are incomplete", () => {
    expect(assessFinancialPreferences({
      ...emptyFinancialPreferences,
      maximumMonthlyExpenditureMinor: 200000,
      upfrontAffordabilityMinor: 100000,
      monthlyContributionMinor: 150000,
      monthlyBufferMinor: 25000,
    }, { monthlyMinor: 160000, monthlyComplete: false, upfrontMinor: null })).toEqual({
      monthlyLimit: "unknown",
      upfrontLimit: "unknown",
      contribution: "unknown",
      effectiveMonthlyLimitMinor: 175000,
    });
  });
});
