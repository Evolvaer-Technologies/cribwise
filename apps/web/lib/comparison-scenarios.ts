import {
  analyzeTradeoffs,
  comparisonObservation,
  evaluateCandidate,
  type CandidateDecision,
  type ComparisonCandidate,
  type ComparisonEvidence,
  type TradeoffAnalysis,
} from "./comparison-decision";
import type { HardConstraint, WeightedPreference } from "./housing-preferences";

export const COMPARISON_SCENARIO_VERSION = "comparison-scenario-v1";

export type ScenarioAdjustment = {
  rentChangeWeekly: number;
  utilitiesWeekly: number | null;
  commuteChangeMinutes: number;
  occupancy: number;
};

export type ScenarioCandidateResult = {
  decision: CandidateDecision;
  weeklyCostPerPerson: number | null;
  monthlyCostPerPersonMinor: number | null;
  commuteMinutes: number | null;
};

export function simulateComparisonCandidate(
  candidate: ComparisonCandidate,
  adjustment: ScenarioAdjustment,
  constraints: HardConstraint[],
  preferences: WeightedPreference[],
): ScenarioCandidateResult {
  if (!Number.isFinite(adjustment.rentChangeWeekly) || adjustment.rentChangeWeekly < -100_000 ||
      adjustment.rentChangeWeekly > 100_000 ||
      !(adjustment.utilitiesWeekly === null || (Number.isFinite(adjustment.utilitiesWeekly) &&
        adjustment.utilitiesWeekly >= 0 && adjustment.utilitiesWeekly <= 100_000)) ||
      !Number.isFinite(adjustment.commuteChangeMinutes) || adjustment.commuteChangeMinutes < -240 ||
      adjustment.commuteChangeMinutes > 240 ||
      !Number.isInteger(adjustment.occupancy) || adjustment.occupancy < 1 || adjustment.occupancy > 20)
    throw new Error("Scenario inputs are outside supported limits.");

  const observation = (attribute: ComparisonCandidate["observations"][number]["attribute"]) =>
    candidate.observations.find(item => item.attribute === attribute && item.status === "known");
  const rent = observation("weekly_rent");
  const rentPerPerson = typeof rent?.value === "number"
    ? rent.value / (rent.unit === "GBP_minor/week" ? 100 : 1)
    : null;
  const commute = observation("commute_minutes");
  const baseCommute = typeof commute?.value === "number"
    ? commute.value
    : typeof commute?.value === "string"
      ? Number(commute.value.match(/\b(\d+)\s*min(?:ute)?s?\b/i)?.[1] ?? NaN)
      : NaN;
  const commuteMinutes = Number.isFinite(baseCommute)
    ? Math.max(0, baseCommute + adjustment.commuteChangeMinutes)
    : null;
  const adjustedHouseholdRent = rentPerPerson === null
    ? null
    : Math.max(0, rentPerPerson + adjustment.rentChangeWeekly);
  const weeklyCostPerPerson = adjustedHouseholdRent === null || adjustment.utilitiesWeekly === null
    ? null
    : (adjustedHouseholdRent + adjustment.utilitiesWeekly) / adjustment.occupancy;
  const adjustedRentPerPerson = adjustedHouseholdRent === null
    ? null
    : adjustedHouseholdRent / adjustment.occupancy;
  const monthlyCostPerPersonMinor = weeklyCostPerPerson === null
    ? null
    : Math.round(weeklyCostPerPerson * 52 / 12 * 100);
  const evidence: ComparisonEvidence[] = [{
    source: "user",
    verification: "unverified",
    freshness: "unknown",
    observedAt: null,
    reference: "hypothetical-scenario",
  }];
  const unaffected = candidate.observations.filter(item =>
    !["weekly_rent", "monthly_cost", "commute_minutes"].includes(item.attribute));
  const scenarioObservations = [
    ...(adjustedRentPerPerson === null ? [] : [
      comparisonObservation("weekly_rent", Math.round(adjustedRentPerPerson * 100), "known",
        "GBP_minor/week", evidence),
    ]),
    comparisonObservation(
      "monthly_cost",
      monthlyCostPerPersonMinor,
      monthlyCostPerPersonMinor === null ? "unknown" : "known",
      "GBP_minor/month",
      evidence,
    ),
    ...(commuteMinutes === null ? [] : [
      comparisonObservation("commute_minutes", commuteMinutes, "known", "minutes", evidence),
    ]),
  ];
  const scenarioCandidate = {
    ...candidate,
    observations: [...unaffected, ...scenarioObservations],
  };
  return {
    decision: evaluateCandidate(scenarioCandidate, constraints, preferences),
    weeklyCostPerPerson,
    monthlyCostPerPersonMinor,
    commuteMinutes,
  };
}

export function compareRankingStability(
  decisions: CandidateDecision[],
  baselineValues: Map<string, number | null>,
): { comparablePairs: number; agreeingPairs: number; agreementPercent: number | null } {
  const scored = decisions.filter(item => item.suitabilityScore !== null &&
    Number.isFinite(baselineValues.get(item.candidateId)));
  let comparablePairs = 0;
  let agreeingPairs = 0;
  for (let i = 0; i < scored.length; i++) for (let j = i + 1; j < scored.length; j++) {
    const first = scored[i];
    const second = scored[j];
    const advancedDifference = first.suitabilityScore! - second.suitabilityScore!;
    const baselineDifference = baselineValues.get(second.candidateId)! - baselineValues.get(first.candidateId)!;
    if (advancedDifference === 0 || baselineDifference === 0) continue;
    comparablePairs++;
    if (Math.sign(advancedDifference) === Math.sign(baselineDifference)) agreeingPairs++;
  }
  return {
    comparablePairs,
    agreeingPairs,
    agreementPercent: comparablePairs
      ? Math.round(agreeingPairs / comparablePairs * 10_000) / 100
      : null,
  };
}

export function analyzeScenarioTradeoffs(
  results: ScenarioCandidateResult[],
  preferences: WeightedPreference[],
): TradeoffAnalysis {
  return analyzeTradeoffs(results.map(item => item.decision), preferences);
}
