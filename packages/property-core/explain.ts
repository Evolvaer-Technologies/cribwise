import type { Recommendation } from "./decisions";
import type { Features, Feature } from "./features";
import type { Contradiction } from "./contradictions";

export const algorithmVersion = "kw-305.1";
const actions = {
  exact_match: "review_identity",
  strong_candidate: "review_identity",
  possible_match: "request_more_evidence",
  no_match: "keep_separate",
  contradictory_identity: "block_match",
} as const;

export function explain(
  candidateId: string,
  features: Features,
  contradictions: Contradiction[],
  similarityScore: number,
  { decision, reason }: Recommendation,
) {
  const keys = Object.keys(features) as Feature[];
  return {
    algorithmVersion,
    candidateId,
    decision,
    reason,
    recommendedAction: actions[decision],
    similarityScore,
    matchingFeatures: keys.filter((k) => (features[k] ?? 0) > 0),
    missingFeatures: keys.filter((k) => features[k] === null),
    contradictions,
    features,
  };
}
export type MatchExplanation = ReturnType<typeof explain>;
