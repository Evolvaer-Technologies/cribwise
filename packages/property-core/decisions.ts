import type { Features } from "./features";
import type { Contradiction } from "./contradictions";
import type { Prepared } from "./normalise";

export type Decision =
  "exact_match" | "strong_candidate" | "possible_match" | "no_match" | "contradictory_identity";
export type Recommendation = { decision: Decision; reason: string };

export function decide(
  a: Prepared,
  f: Features,
  issues: Contradiction[],
  score: number,
): Recommendation {
  if (issues.some((issue) => issue.blocking)) {
    return {
      decision: "contradictory_identity",
      reason: "A blocking identity conflict overrides the score.",
    };
  }
  if (f.locality === 0 && f.postcode === 0 && f.registry !== 1) {
    return {
      decision: "no_match",
      reason: "Both locality and postcode disagree without a registry match.",
    };
  }
  const unitResolved = a.level === "building" || f.confirmedUnit === 1;
  const anchor =
    (f.buildingNumber === 1 || f.buildingName === 1 || f.buildingIdentifier === 1) &&
    (f.street ?? 0) >= 0.75 &&
    (f.postcode === 1 || f.locality === 1);
  if (!issues.length && unitResolved) {
    if (f.registry === 1)
      return {
        decision: "exact_match",
        reason: "Trusted entity registry IDs agree without contradictions.",
      };
    if (
      anchor &&
      score >= 70 &&
      f.precision === 1 &&
      f.reliability !== 0 &&
      (a.level !== "room" || f.parentUnit === 1)
    ) {
      return {
        decision: "strong_candidate",
        reason: "Precise address and entity details agree above the review threshold.",
      };
    }
  }
  if (
    f.registry === 1 ||
    (score >= 35 && (anchor || (f.street ?? 0) >= 0.65 || (f.unit === 1 && f.buildingNumber === 1)))
  ) {
    return {
      decision: "possible_match",
      reason: issues.length
        ? "Resolve conflicting details before review."
        : !unitResolved
          ? "Both unit labels need confirmation."
          : a.level === "room" && f.parentUnit !== 1
            ? "Confirm the parent dwelling for this room."
            : "More precise or reliable address evidence is needed.",
    };
  }
  return { decision: "no_match", reason: "Insufficient specific identity evidence." };
}
