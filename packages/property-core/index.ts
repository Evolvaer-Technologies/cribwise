import { prepare, type IdentityRecord } from "./normalise";
import { buildIndex } from "./retrieval";
import { extract } from "./features";
import { detectContradictions } from "./contradictions";
import { score } from "./scoring";
import { decide } from "./decisions";
import { explain } from "./explain";

export { normaliseAddress, IdentityRecordSchema, type IdentityRecord } from "./normalise";
export { algorithmVersion, type MatchExplanation } from "./explain";
export type { Decision } from "./decisions";

// Build from an already authorised snapshot. No database access or mutation capabilities.
export function createIdentityResolver(
  records: readonly IdentityRecord[],
  options: {
    trustedRegistryNamespaces?: readonly string[];
  } = {},
) {
  const trusted = new Set(options.trustedRegistryNamespaces);
  const retrieve = buildIndex(records.map(prepare));
  return (input: IdentityRecord) => {
    const query = prepare(input);
    const { hits, truncated } = retrieve(query);
    const candidates = [...hits].map((candidate) => {
      const features = extract(query, candidate, trusted);
      const issues = detectContradictions(features, query, candidate);
      const similarity = score(features, issues);
      return explain(
        candidate.id,
        features,
        issues,
        similarity,
        decide(query, features, issues, similarity),
      );
    });
    const priority = {
      exact_match: 0,
      strong_candidate: 1,
      possible_match: 2,
      no_match: 3,
      contradictory_identity: 4,
    };
    candidates.sort(
      (a, b) =>
        priority[a.decision] - priority[b.decision] ||
        b.similarityScore - a.similarityScore ||
        (a.candidateId < b.candidateId ? -1 : a.candidateId === b.candidateId ? 0 : 1),
    );
    return { mode: "suggestion_only" as const, candidates, truncated };
  };
}
export * from "./address-resolution";
export * from "./timeline";
