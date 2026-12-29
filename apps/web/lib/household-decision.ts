import { calculateHouseholdContributions } from "@evolvaer/contracts";
import { evaluateCandidate, type CandidateDecision, type ComparisonCandidate } from "./comparison-decision";
import type { HardConstraint, WeightedPreference } from "./housing-preferences";

export const HOUSEHOLD_DECISION_VERSION = "household-decision-v2";

export type HouseholdEvaluationModel = "average" | "minimum" | "balanced";

export type HouseholdMemberPreferences = {
  memberId: string;
  hardConstraints: HardConstraint[];
  weightedPreferences: WeightedPreference[];
};

export type SharedRequirement = {
  id: string;
  createdBy: string;
  constraint: HardConstraint;
  approvals: { memberId: string; agreed: boolean }[];
};

export type HouseholdConflict = {
  field: string;
  memberIds: string[];
  category: "mandatory" | "preference";
  description: string;
  compromise: string;
};

export function detectHouseholdConflicts(
  members: HouseholdMemberPreferences[],
): HouseholdConflict[] {
  const byField = new Map<string, { memberId: string; constraint: HardConstraint }[]>();
  for (const member of members) for (const constraint of member.hardConstraints) {
    const records = byField.get(constraint.field) ?? [];
    records.push({ memberId: member.memberId, constraint });
    byField.set(constraint.field, records);
  }
  const conflicts: HouseholdConflict[] = [];
  for (const [field, records] of byField) {
    const equalValues = new Set(records.filter(item => item.constraint.operator === "equals")
      .map(item => String(item.constraint.value).normalize("NFKC").trim().toLocaleLowerCase("en-GB")));
    const minimum = Math.max(...records.filter(item => item.constraint.operator === "at_least")
      .map(item => Number(item.constraint.value)), -Infinity);
    const maximum = Math.min(...records.filter(item => item.constraint.operator === "at_most")
      .map(item => Number(item.constraint.value)), Infinity);
    const unequalEquals = equalValues.size > 1;
    const rangeConflict = minimum > maximum ||
      [...equalValues].some(value => {
        const numeric = Number(value);
        return Number.isFinite(numeric) && (numeric < minimum || numeric > maximum);
      });
    if (!unequalEquals && !rangeConflict) continue;
    conflicts.push({
      field,
      memberIds: [...new Set(records.map(item => item.memberId))],
      category: "mandatory",
      description: unequalEquals
        ? `Members have incompatible ${field.replaceAll("_", " ")} requirements.`
        : `The shared ${field.replaceAll("_", " ")} limits cannot all be met.`,
      compromise: `Discuss a broader acceptable ${field.replaceAll("_", " ")} range together. No member requirement has been changed.`,
    });
  }
  const preferencesByField = new Map<string, { memberId: string; preference: WeightedPreference }[]>();
  for (const member of members) for (const preference of member.weightedPreferences) {
    const records = preferencesByField.get(preference.field) ?? [];
    records.push({ memberId: member.memberId, preference });
    preferencesByField.set(preference.field, records);
  }
  for (const [field, records] of preferencesByField) {
    if (records.length < 2) continue;
    const numeric = records.every(({ preference }) => typeof preference.desiredValue === "number");
    const wantsMore = records.filter(({ preference }) => preference.direction === "prefer_more");
    const wantsLess = records.filter(({ preference }) =>
      preference.direction === "prefer_less");
    const equalValues = new Set(records.filter(({ preference }) => preference.direction === "match")
      .map(({ preference }) => String(preference.desiredValue).normalize("NFKC").trim().toLocaleLowerCase("en-GB")));
    const opposingDirections = wantsMore.length > 0 && wantsLess.length > 0;
    const divergentTargets = !numeric && equalValues.size > 1;
    if (!opposingDirections && !divergentTargets) continue;
    conflicts.push({
      field,
      memberIds: [...new Set(records.map(item => item.memberId))],
      category: "preference",
      description: `Shared priorities pull in different directions for ${field.replaceAll("_", " ")}.`,
      compromise: `Compare the trade-offs across this attribute. Individual preferences remain unchanged.`,
    });
  }
  return conflicts;
}

export type HouseholdCandidateResult = {
  candidateId: string;
  memberResults: { memberId: string; decision: CandidateDecision }[];
  collectiveSuitability: number | null;
  meanSuitability: number | null;
  minimumSuitability: number | null;
  evaluationModel: HouseholdEvaluationModel;
  mandatoryStatus: "satisfied" | "violated" | "unknown" | "not_applicable";
  evidenceCoverage: { covered: number; relevant: number; percent: number | null };
  limitations: string[];
  fairness: number;
  scoredMembers: number;
  memberCount: number;
  sharedRequirementResults: {
    id: string;
    field: string;
    status: "agreed" | "pending" | "declined";
    satisfied: number | null;
  }[];
};

export function evaluateHouseholdCandidate(
  candidate: ComparisonCandidate,
  members: HouseholdMemberPreferences[],
  sharedRequirements: SharedRequirement[],
  model: HouseholdEvaluationModel | number,
): HouseholdCandidateResult {
  const evaluationModel: HouseholdEvaluationModel = typeof model === "number"
    ? model === 0 ? "average" : model === 1 ? "minimum" : "balanced"
    : model;
  if (!["average", "minimum", "balanced"].includes(evaluationModel) ||
      (typeof model === "number" && (!Number.isFinite(model) || model < 0 || model > 1)))
    throw new Error("Choose a supported household evaluation model.");
  const memberResults = members.map(member => ({
    memberId: member.memberId,
    decision: evaluateCandidate(candidate, member.hardConstraints, member.weightedPreferences),
  }));
  const scores = memberResults.flatMap(item =>
    item.decision.suitabilityScore === null ? [] : [item.decision.suitabilityScore]);
  const mean = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  const minimum = scores.length ? Math.min(...scores) : null;
  const collective = mean === null ? null
    : evaluationModel === "average" ? mean
      : evaluationModel === "minimum" ? minimum
        : (mean + (minimum ?? mean)) / 2;
  const collectiveSuitability = collective === null ? null : Math.round(collective * 100) / 100;
  const sharedRequirementEvaluations = sharedRequirements.map(requirement => ({
    requirement,
    decision: evaluateCandidate(candidate, [requirement.constraint], []),
  }));
  const activeSharedRequirements = sharedRequirementEvaluations.filter(({ requirement }) =>
    members.length > 0 && members.every(member =>
      requirement.approvals.some(vote => vote.memberId === member.memberId && vote.agreed)));
  const sharedRequirementResults = sharedRequirements.map(requirement => {
    const votes = requirement.approvals;
    const declined = votes.some(vote => !vote.agreed);
    const unanimous = members.length > 0 && members.every(member =>
      votes.some(vote => vote.memberId === member.memberId && vote.agreed));
    const decision = sharedRequirementEvaluations.find(item => item.requirement.id === requirement.id)?.decision;
    const status = decision?.constraints[0]?.status;
    return {
      id: requirement.id,
      field: requirement.constraint.field,
      status: declined ? "declined" as const : unanimous ? "agreed" as const : "pending" as const,
      satisfied: unanimous ? status === "satisfied" ? 1 : status === "violated" ? 0 : null : null,
    };
  });
  const constraintStates = [
    ...memberResults.flatMap(item => item.decision.constraints.map(constraint => constraint.status)),
    ...activeSharedRequirements.flatMap(({ decision }) =>
      decision.constraints.map(item => item.status)),
  ];
  const mandatoryStatus = constraintStates.includes("violated") ? "violated"
    : constraintStates.includes("unknown") ? "unknown"
      : constraintStates.length && constraintStates.every(status => status === "not_applicable")
        ? "not_applicable" : constraintStates.length ? "satisfied" : "not_applicable";
  const covered = memberResults.reduce((sum, item) => sum + item.decision.evidenceCoverage.covered, 0) +
    activeSharedRequirements.reduce((sum, item) => sum + item.decision.evidenceCoverage.covered, 0);
  const relevant = memberResults.reduce((sum, item) => sum + item.decision.evidenceCoverage.relevant, 0) +
    activeSharedRequirements.reduce((sum, item) => sum + item.decision.evidenceCoverage.relevant, 0);
  const limitations = [
    ...(scores.length < members.length ? [`${members.length - scores.length} member(s) have no score from usable explicit preferences.`] : []),
    ...(mandatoryStatus === "violated" ? ["At least one member's mandatory requirement is violated; collective suitability does not override it."] : []),
    ...(mandatoryStatus === "unknown" ? ["At least one mandatory requirement is unknown because the property evidence is missing or conflicting."] : []),
    ...(sharedRequirements.some(requirement => !members.length ||
      !members.every(member => requirement.approvals.some(vote => vote.memberId === member.memberId && vote.agreed)))
      ? ["Some shared requirement proposals are not unanimously agreed and are not active."] : []),
  ];
  return {
    candidateId: candidate.id,
    memberResults,
    collectiveSuitability,
    mandatoryStatus,
    evidenceCoverage: {
      covered,
      relevant,
      percent: relevant ? Math.round(covered / relevant * 100) : null,
    },
    limitations,
    fairness: evaluationModel === "average" ? 0 : evaluationModel === "minimum" ? 1 : 0.5,
    meanSuitability: mean === null ? null : Math.round(mean * 100) / 100,
    minimumSuitability: minimum === null ? null : Math.round(minimum * 100) / 100,
    evaluationModel,
    scoredMembers: scores.length,
    memberCount: members.length,
    sharedRequirementResults,
  };
}

export function nonDominatedHouseholdCandidates(
  results: HouseholdCandidateResult[],
): string[] {
  if (results.length < 2) return results.map(result => result.candidateId);
  const scoredMemberSets = results.map(result => result.memberResults
    .filter(item => item.decision.suitabilityScore !== null)
    .map(item => item.memberId).sort());
  const baseline = scoredMemberSets[0];
  if (!baseline.length || scoredMemberSets.some(ids =>
    ids.length !== baseline.length || ids.some((id, index) => id !== baseline[index])))
    return [];
  const scores = new Map(results.map(result => [result.candidateId, new Map(
    result.memberResults.map(item => [item.memberId, item.decision.suitabilityScore]),
  )]));
  return results.filter(candidate => !results.some(other => {
    if (candidate.candidateId === other.candidateId) return false;
    const a = scores.get(candidate.candidateId)!;
    const b = scores.get(other.candidateId)!;
    let strictlyBetter = false;
    for (const memberId of baseline) {
      const aScore = a.get(memberId);
      const bScore = b.get(memberId);
      if (aScore === null || bScore === null || aScore === undefined || bScore === undefined) return false;
      if (bScore < aScore) return false;
      if (bScore > aScore) strictlyBetter = true;
    }
    return strictlyBetter;
  })).map(result => result.candidateId);
}

export function majorityVoteBaseline(
  votes: { comparisonId: string; selectedOption: "A" | "B" }[],
  comparisonId: string,
): { optionA: number; optionB: number; result: "A" | "B" | "tie" | "no_votes" } {
  const relevant = votes.filter(vote => vote.comparisonId === comparisonId);
  const optionA = relevant.filter(vote => vote.selectedOption === "A").length;
  const optionB = relevant.filter(vote => vote.selectedOption === "B").length;
  return {
    optionA,
    optionB,
    result: optionA === 0 && optionB === 0 ? "no_votes" : optionA === optionB ? "tie" : optionA > optionB ? "A" : "B",
  };
}

export type AllocationMode = "equal" | "custom" | "room" | "proportional" | "hybrid";

export function calculateHouseholdAllocation(
  memberIds: string[],
  totalMinor: number,
  mode: AllocationMode,
  requestedShares: Record<string, number> = {},
): { totalMinor: number; shares: { memberId: string; amountMinor: number }[] } {
  if (memberIds.length < 1 || memberIds.length > 20 || new Set(memberIds).size !== memberIds.length)
    throw new Error("Household allocation requires 1–20 unique members.");
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 0 || totalMinor > 1_000_000_000)
    throw new Error("Enter a valid non-negative total in minor currency units.");
  if (!["equal", "custom", "room", "proportional", "hybrid"].includes(mode))
    throw new Error("Choose an allocation method.");
  if (mode !== "equal" && (memberIds.some(memberId =>
    !Number.isSafeInteger(requestedShares[memberId]) || requestedShares[memberId] < 0) ||
      Object.keys(requestedShares).some(memberId => !memberIds.includes(memberId))))
    throw new Error(mode === "proportional"
      ? "Enter a non-negative whole-number weight for every member."
      : "Enter a non-negative whole-penny share for every member.");
  if ((mode === "custom" || mode === "room") &&
      memberIds.reduce((sum, memberId) => sum + requestedShares[memberId], 0) !== totalMinor)
    throw new Error("Member shares must add up exactly to the total.");
  if (mode === "hybrid" &&
      memberIds.reduce((sum, memberId) => sum + requestedShares[memberId], 0) > totalMinor)
    throw new Error("Fixed contributions cannot exceed the total expense.");
  if (mode === "proportional" &&
      memberIds.reduce((sum, memberId) => sum + BigInt(requestedShares[memberId]), BigInt(0)) === BigInt(0))
    throw new Error("At least one proportional weight must be greater than zero.");
  let finalMinorShares: number[] | null = null;
  if (mode === "proportional") {
    const weights = memberIds.map(memberId => BigInt(requestedShares[memberId]));
    const weightTotal = weights.reduce((sum, weight) => sum + weight, BigInt(0));
    const allocations = weights.map(weight => {
      const numerator = BigInt(totalMinor) * weight;
      return { amount: Number(numerator / weightTotal), remainder: numerator % weightTotal };
    });
    let remaining = totalMinor - allocations.reduce((sum, item) => sum + item.amount, 0);
    const order = allocations.map((item, index) => ({ index, remainder: item.remainder }))
      .sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
    for (let i = 0; remaining > 0; i++, remaining--) allocations[order[i].index].amount++;
    finalMinorShares = allocations.map(item => item.amount);
  } else if (mode === "hybrid") {
    const amounts = memberIds.map(memberId => requestedShares[memberId]);
    const remaining = totalMinor - amounts.reduce((sum, amount) => sum + amount, 0);
    const equal = Math.floor(remaining / amounts.length);
    const extraPennies = remaining % amounts.length;
    finalMinorShares = amounts.map((amount, i) => amount + equal + (i < extraPennies ? 1 : 0));
  } else if (mode === "custom" || mode === "room") {
    finalMinorShares = memberIds.map(memberId => requestedShares[memberId]);
  }
  const normalizedShares = finalMinorShares?.map((amountMinor, index) => ({
    memberId: memberIds[index],
    amount: { currency: "GBP", minorUnits: amountMinor },
  }));
  const total = { currency: "GBP", minorUnits: totalMinor };
  const expense = {
    id: "00000000-0000-0000-0000-000000000000",
    category: "rent" as const,
    amount: total,
    ...(mode !== "equal" && mode !== "room" ? {
      rule: {
        kind: "fixed" as const,
        shares: normalizedShares!,
      },
    } : {}),
    ...(mode === "room" ? {
      roomRents: normalizedShares!,
    } : {}),
  };
  const result = calculateHouseholdContributions({
    members: memberIds,
    period: "week",
    total,
    expenses: [expense],
  });
  const shares = result.contributions.map(item => ({
    memberId: item.memberId,
    amountMinor: item.amount.minorUnits,
  }));
  if (shares.reduce((sum, item) => sum + item.amountMinor, 0) !== totalMinor)
    throw new Error("Member shares do not reconcile to the total.");
  return { totalMinor, shares };
}

export function allocationApprovalsComplete(
  memberIds: string[],
  approvals: { memberId: string; agreed: boolean }[],
): boolean {
  return memberIds.length > 0 && memberIds.every(memberId =>
    approvals.some(approval => approval.memberId === memberId && approval.agreed)) &&
    !approvals.some(approval => !approval.agreed);
}
