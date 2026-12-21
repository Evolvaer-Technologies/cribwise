import type { DestinationPreference, FinancialPreferences, WeightedPreference } from "./housing-preferences";

export type RejectionReason =
  | "too_expensive"
  | "too_small"
  | "wrong_area"
  | "commute"
  | "condition"
  | "other";

export type HousingFeedbackEvent = {
  eventType: "shortlist_add" | "recommendation_rejection" | "recommendation_usefulness" |
    "suggestion_accept" | "suggestion_dismiss";
  listingId: string | null;
  reason: RejectionReason | null;
  observedWeeklyRentMinor: number | null;
  observedArea: string | null;
  useful: boolean | null;
  suggestionKey: string | null;
};

export type PreferenceSuggestion = {
  key: string;
  preference: WeightedPreference;
  explanation: string;
  sampleSize: number;
};

export function suggestHousingPreferences(
  events: HousingFeedbackEvent[],
  existing: WeightedPreference[],
): PreferenceSuggestion[] {
  const suggestions: PreferenceSuggestion[] = [];
  const existingFields = new Set(existing.map(item => item.field));
  const shortlistedByArea = new Map<string, Set<string>>();
  for (const event of events) {
    if (event.eventType !== "shortlist_add" || !event.listingId || !event.observedArea) continue;
    const area = event.observedArea.trim();
    if (!area) continue;
    const listings = shortlistedByArea.get(area) ?? new Set<string>();
    listings.add(event.listingId);
    shortlistedByArea.set(area, listings);
  }
  if (!existingFields.has("area")) {
    const [area, listings] = [...shortlistedByArea.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .find(([label, ids]) => label.length <= 100 && ids.size >= 3) ?? [];
    if (area && listings) suggestions.push({
      key: `area:${area.toLowerCase()}`,
      preference: {
        id: `suggested-area-${area.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`,
        field: "area",
        desiredValue: area,
        weight: 2,
        direction: "match",
        source: "inferred",
      },
      explanation: `You shortlisted ${listings.size} different homes in ${area}.`,
      sampleSize: listings.size,
    });
  }

  if (!existingFields.has("weekly_rent")) {
    const rejected = new Map<string, number>();
    for (const event of events) {
      if (event.eventType !== "recommendation_rejection" || event.reason !== "too_expensive" ||
          !event.listingId || !Number.isSafeInteger(event.observedWeeklyRentMinor) ||
          (event.observedWeeklyRentMinor ?? 0) <= 0) continue;
      rejected.set(event.listingId, event.observedWeeklyRentMinor!);
    }
    if (rejected.size >= 3) {
      const amounts = [...rejected.values()].sort((a, b) => a - b);
      const median = amounts[Math.floor((amounts.length - 1) / 2)];
      const desiredValue = Math.max(1, Math.round(median / 100));
      suggestions.push({
        key: "weekly-rent:repeated-expensive-rejections",
        preference: {
          id: "suggested-weekly-rent",
          field: "weekly_rent",
          desiredValue,
          weight: 2,
          direction: "prefer_less",
          source: "inferred",
        },
        explanation: `You marked ${rejected.size} different homes as too expensive; their middle weekly rent was £${desiredValue}.`,
        sampleSize: rejected.size,
      });
    }
  }
  return suggestions;
}

export type FinancialAssessment = {
  monthlyLimit: "within" | "over" | "unknown" | "not_set";
  upfrontLimit: "within" | "over" | "unknown" | "not_set";
  contribution: "within" | "over" | "unknown" | "not_set";
  effectiveMonthlyLimitMinor: number | null;
};

export function assessFinancialPreferences(
  preferences: FinancialPreferences,
  costs: { monthlyMinor: number | null; monthlyComplete: boolean; upfrontMinor: number | null },
): FinancialAssessment {
  const maximum = preferences.maximumMonthlyExpenditureMinor;
  const effective = maximum === null ? null : maximum - (preferences.monthlyBufferMinor ?? 0);
  const status = (
    limit: number | null,
    amount: number | null,
    complete = true,
  ): FinancialAssessment["monthlyLimit"] => {
    if (limit === null) return "not_set";
    if (amount === null || !complete) return "unknown";
    return amount <= limit ? "within" : "over";
  };
  return {
    monthlyLimit: status(effective, costs.monthlyMinor, costs.monthlyComplete),
    upfrontLimit: status(preferences.upfrontAffordabilityMinor, costs.upfrontMinor),
    contribution: status(preferences.monthlyContributionMinor, costs.monthlyMinor, costs.monthlyComplete),
    effectiveMonthlyLimitMinor: effective,
  };
}

export type PreferenceEvaluationInput = {
  suggestionEvents: { accepted: number; dismissed: number };
  usefulnessEvents: { useful: number; notUseful: number };
  constraints: { satisfied: number; violated: number; unknown: number };
  rankingComparisons: { explicitBaselineRank: number; adaptiveRank: number; adaptiveChoiceUseful: boolean; baselineChoiceUseful: boolean }[];
};

const fraction = (numerator: number, denominator: number) =>
  denominator ? numerator / denominator : null;

export function evaluatePreferenceOutcomes(input: PreferenceEvaluationInput) {
  const ranked = input.rankingComparisons;
  const maxRank = Math.max(1, ...ranked.flatMap(row => [row.explicitBaselineRank, row.adaptiveRank]));
  const stability = ranked.length
    ? ranked.reduce((sum, row) => sum + (1 - Math.abs(row.explicitBaselineRank - row.adaptiveRank) / maxRank), 0) / ranked.length
    : null;
  return {
    suggestionAcceptanceRate: fraction(
      input.suggestionEvents.accepted,
      input.suggestionEvents.accepted + input.suggestionEvents.dismissed,
    ),
    recommendationUsefulnessRate: fraction(
      input.usefulnessEvents.useful,
      input.usefulnessEvents.useful + input.usefulnessEvents.notUseful,
    ),
    constraintSatisfactionRate: fraction(
      input.constraints.satisfied,
      input.constraints.satisfied + input.constraints.violated,
    ),
    unknownConstraintCount: input.constraints.unknown,
    rankingStability: stability,
    explicitBaselineUsefulRate: fraction(
      ranked.filter(row => row.baselineChoiceUseful).length,
      ranked.length,
    ),
    adaptiveUsefulRate: fraction(
      ranked.filter(row => row.adaptiveChoiceUseful).length,
      ranked.length,
    ),
  };
}

export function destinationScheduleSummary(destinations: DestinationPreference[]) {
  return destinations.map(destination => ({
    id: destination.id,
    location: destination.locationLabel,
    kind: destination.kind,
    frequencyPerWeek: destination.daysOfWeek.length,
    daysOfWeek: [...destination.daysOfWeek].sort((a, b) => a - b),
    arrivalBy: destination.arrivalBy,
    departureAfter: destination.departureAfter,
    overnight: destination.overnight,
    weeksPerYear: destination.weeksPerYear,
  }));
}
