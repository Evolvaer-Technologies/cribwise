# KW-303 · Evidence and provenance

The [shared contracts](../../packages/contracts/evidence.ts) describe evidence snapshots. The [dependency helpers](../../packages/contracts/evidence-dependencies.ts) validate a supplied history in memory. There is no retrieval, model execution, database, job or publication path in this layer.

## Contract map

| Contract | Meaning |
| --- | --- |
| EvidenceSource | Type and opaque source reference. Sources can be official records, listings, community contributions, personal sources, calculations, AI or other sources. Calculations require calculationVersion and AI requires modelVersion. |
| EvidenceRecord | One claim at one target for a specific UUID and positive revision. Records carry origin, source, target matching, time, confidence, visibility, processing version, supporting references and optional correction or replacement links. |
| EvidenceClaim | A stable fact key, original JSON and a separately normalised field. Known values support text, booleans, measurements with units and KW-302 integer minor-unit money. |
| EvidenceReference | A recordId and exact revision. A reference never silently advances to newer content. |
| ObservationTimestamp | An offset-aware ISO timestamp in a known field, or an explicit unknown, unavailable or not_applicable state. |
| VerificationStatus | unverified, corroborated, independently_verified, disputed, superseded or withdrawn. |
| ConfidenceAssessment | A named method and score from 0 to 1 or an explicit missing state. Dimension identifies extraction, matching, claim, calculation or prediction. |
| EvidenceVisibility | One of four explicit processing scopes. Private, shared and restricted scopes require their corresponding IDs. |
| EvidenceConflict | A separate relationship across at least two distinct records reporting the same fact for the same target, with an optional resolution record. |
| DerivedInsight | A summary, target, visibility, generation instant, confidence, calculation or model version and at least one pinned supporting record. |

Use the corresponding Schema export with safeParse at untrusted boundaries. Strict schemas reject unexpected fields. A property target uses the existing building, dwelling or room ID and level. A geography target uses level geography and a stable area UUID. The caller must resolve IDs against the authoritative property or geography registry. A confirmed targetMatch is a separate assertion about attribution.

## Time and verification

An official record can describe a different dwelling or an earlier period. An extraction score of 1 can describe a perfectly copied false claim. Neither changes verification status. An independent review process must explicitly supply any verification change. Keep uncertain claims available for review without claiming that they are facts.

Observation time describes the underlying event. retrievedAt records when the input became available. Missing observation time is represented explicitly. An absent retrieval timestamp and observations later than retrieval are invalid. Validity is a separate field with an inclusive from and exclusive until. Supply explicit unknown validity when no defensible window exists. The caller chooses the window using source-specific rules. No default age or retrieval-time substitution is applied.

## Visibility and data handling

The [origin policy](data-origin-policy.md) still applies. For example, an imported advert can have source type listing, origin user_private and private visibility. The source type alone cannot establish an audience.

| Input scope | Permitted destination under canFlowTo |
| --- | --- |
| public | Any explicitly supplied scope |
| private | Private for the same ownerId |
| group_shared | Group-shared for the same groupId |
| restricted | Restricted for the same policyId |

There is no default public visibility. Private user origins and personal sources require private scope. Shared user origins require group scope. History validation checks supporting records, revisions, corrections, replacements and conflicts for visibility expansion. The dependency check also applies the scope rule to every input of the insight, including indirect inputs.

These checks compare classifications only. Resolve authentication, membership, consent, processing purpose and policy eligibility separately on the trusted server. Never accept client-provided scope, origin, matching or verification as authority. Use opaque, non-secret references. Raw originals may include private text or addresses. Exclude them from public projections, telemetry and errors. Do not send private records or detailed invalidation reasons to an unauthorized caller.

## Revisions and conflicts

1. Start at revision 1. appendEvidence returns a new validated history and enforces the next revision for that ID. Keep earlier revisions intact, including raw values and processing versions. A future store must enforce immutable revisions and atomic writes.
2. For independent conflicting claims use distinct record IDs. Create a conflict with pinned claims, a reason and identification time. The validator checks target, claim key, scopes and chronology. It does not infer semantic disagreement from two values.
3. Keep a separate ConflictResolution with ID, reviewer ID, rationale and time. Its outcome either selects an exact member reference or records an inconclusive decision. Preserve previous conflict snapshots when appending the resolution. A selection does not change either claim's verification status.
4. Supply corrects or supersedes to identify prior records that should retire. A withdrawal or material change to content, visibility, matching, verification or processing must create a new revision. A revision change invalidates old dependencies even without an explicit replacement link.

## Dependency checks

```ts
import { DerivedInsightSchema, EvidenceHistorySchema, assessInsight } from "@evolvaer/contracts";

export function checkStoredInsight(candidate: unknown, history: unknown, asOf: string) {
  const insight = DerivedInsightSchema.parse(candidate);
  const snapshot = EvidenceHistorySchema.parse(history);
  return assessInsight(insight, snapshot, asOf);
}
```

Supply a complete trusted snapshot of records and conflicts as of the requested instant, including earlier referenced revisions and newer corrections. A partial snapshot cannot reveal a withheld withdrawal or conflict. Invalid insight shapes and malformed asOf timestamps throw validation errors. assessInsight returns invalid_history for an inconsistent history supplied directly to it.

Recheck before reuse, after source changes and at validity boundaries. Direct and transitive dependencies are checked for missing revisions, cycles, changes, supersession, withdrawal, disputes, unresolved conflicts, expiry, future dates, missing values, uncertain matching, unknown time, demo origin and incompatible visibility. Only a selected conflict member can support a fresh insight after resolution. A decision made after generation requires reassessment with a newly generated insight.

A valid result means the dependencies passed these checks. Unverified evidence can still support a clearly qualified observation. Publication and factual verification remain separate decisions. When a calculation or model changes, the consuming service must compare its required version with the recorded derivation and regenerate as necessary.

## Compatibility and tests

KW-301 PropertyEvidence and PropertyInsight remain available with their existing shapes. They share timestamp, confidence score and measurement validation. Their shorter records lack required provenance fields. Do not automatically promote them or map a legacy verified label to independently_verified without evidence.

Run npm run typecheck and npm run test:unit at the repository root. [Synthetic evidence tests](../../apps/web/tests/unit/evidence.test.ts) include conflicting floor areas, missing observations, offset-aware expiration, group and owner boundaries, corrections, withdrawals, versioned calculations and indirect AI dependencies.
