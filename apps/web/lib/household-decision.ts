import { calculateHouseholdContributions } from "@evolvaer/contracts";
import { evaluateCandidate, type CandidateDecision, type ComparisonCandidate } from "./comparison-decision";
import type { HardConstraint, WeightedPreference } from "./housing-preferences";

export const HOUSEHOLD_DECISION_VERSION = "household-decision-v1";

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
      description: unequalEquals
        ? `Members have incompatible ${field.replaceAll("_", " ")} requirements.`
        : `The shared ${field.replaceAll("_", " ")} limits cannot all be met.`,
      compromise: `Discuss a broader acceptable ${field.replaceAll("_", " ")} range together. No member requirement has been changed.`,
    });
  }
  return conflicts;
}

export type HouseholdCandidateResult = {
  candidateId: string;
  memberResults: { memberId: string; decision: CandidateDecision }[];
  collectiveSuitability: number | null;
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
  fairness: number,
): HouseholdCandidateResult {
  if (!Number.isFinite(fairness) || fairness < 0 || fairness > 1)
    throw new Error("Fairness must be between 0 and 1.");
  const memberResults = members.map(member => ({
    memberId: member.memberId,
    decision: evaluateCandidate(candidate, member.hardConstraints, member.weightedPreferences),
  }));
  const scores = memberResults.flatMap(item =>
    item.decision.suitabilityScore === null ? [] : [item.decision.suitabilityScore]);
  const mean = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  const collectiveSuitability = mean === null ? null
    : Math.round(((1 - fairness) * mean + fairness * Math.min(...scores)) * 100) / 100;
  return {
    candidateId: candidate.id,
    memberResults,
    collectiveSuitability,
    fairness,
    scoredMembers: scores.length,
    memberCount: members.length,
    sharedRequirementResults: sharedRequirements.map(requirement => {
      const votes = requirement.approvals;
      const declined = votes.some(vote => !vote.agreed);
      const unanimous = members.length > 0 && members.every(member =>
        votes.some(vote => vote.memberId === member.memberId && vote.agreed));
      const constraint = requirement.constraint;
      const decision = evaluateCandidate(candidate, [constraint], []);
      const item = decision.constraints[0];
      return {
        id: requirement.id,
        field: constraint.field,
        status: declined ? "declined" as const : unanimous ? "agreed" as const : "pending" as const,
        satisfied: unanimous ? item?.status === "satisfied" ? 1 : item?.status === "violated" ? 0 : null : null,
      };
    }),
  };
}

export type AllocationMode = "equal" | "custom" | "room";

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
  if (!["equal", "custom", "room"].includes(mode))
    throw new Error("Choose an allocation method.");
  if (mode !== "equal" && (memberIds.some(memberId =>
    !Number.isSafeInteger(requestedShares[memberId]) || requestedShares[memberId] < 0) ||
      Object.keys(requestedShares).some(memberId => !memberIds.includes(memberId))))
    throw new Error("Enter a non-negative whole-penny share for every member.");
  if (mode !== "equal" &&
      memberIds.reduce((sum, memberId) => sum + requestedShares[memberId], 0) !== totalMinor)
    throw new Error("Member shares must add up exactly to the total.");
  const total = { currency: "GBP", minorUnits: totalMinor };
  const expense = {
    id: "00000000-0000-0000-0000-000000000000",
    category: "rent" as const,
    amount: total,
    ...(mode === "custom" ? {
      rule: {
        kind: "fixed" as const,
        shares: memberIds.map(memberId => ({
          memberId,
          amount: { currency: "GBP", minorUnits: requestedShares[memberId] },
        })),
      },
    } : {}),
    ...(mode === "room" ? {
      roomRents: memberIds.map(memberId => ({
        memberId,
        amount: { currency: "GBP", minorUnits: requestedShares[memberId] },
      })),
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
