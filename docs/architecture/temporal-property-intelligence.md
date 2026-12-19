# KW-308 · Temporal property intelligence

## Boundary

`propertyTimeline` in `@evolvaer/property-core` is a read-only query over an authorised snapshot. `@evolvaer/contracts` exports TemporalObservation, TimelineQuery, TimelineEntry and PropertyTimeline with runtime schemas. No migration, public endpoint, feature activation or scheduled retention worker is introduced.

Use one KW-304 scope, exact KW-303 visibility principal, property ID, entity level and category per call. The supported categories are rental_price, availability, epc, heating, insulation, council_tax, utility_expenses, broadband, property_condition, maintenance and neighbourhood. Neighbourhood reports in this view must be explicitly attributed to the target property. A geographical match alone does not establish that attribution.

```ts
import { propertyTimeline } from "@evolvaer/property-core";

const timeline = propertyTimeline(authorisedObservations, {
  scopeId, visibility, target,
  category: "heating",
  claimKey: "system",
  at: "2026-01-10T00:00:00Z",
  knownAt: "2026-01-20T00:00:00Z",
  staleBefore: "2025-01-01T00:00:00Z"
}, authorisedConflicts);
```

## Preparing the snapshot

- Check current access and the canonical feature gate before reading. Obtain the scope and principal from trusted server context. The service checks partition equality and cannot authenticate a caller. Never return the internal timeline wholesale to a public client.
- Read cribwise_property_observations joined to cribwise_evidence_records by scope, property, evidence ID and exact revision. Preserve the evidence observation timestamp and retrieval timestamp separately. Keep the source ID from cribwise_evidence_sources and materialise the KW-303 source for that revision. Include subsequent revisions and lifecycle markers even when they have no new observation row. Map attribute keys to categories explicitly. Do not infer a price basis, category or effective date from prose.
- Append observations under distinct evidence IDs. Use a higher revision for a correction or withdrawal of the same contribution. Preserve the claim key. Use corrects or supersedes for explicit revision links from cribwise_evidence_links. An ordinary higher revision replaces the previous version for current selection. An explicit supersession takes effect at the successor's start. Supply exact evidence references for recorded KW-303 conflicts.
- Supply the full retained history before applying date filters or pagination. Identical repeated events collapse by evidence ID and revision. A different payload at that key is rejected. Demo and derived inputs are rejected. Only confirmed target matches contribute values. Source verification remains separate.
- Pass optional retainUntil from the current retention policy. The service does not determine a legal retention period. Do not log raw inputs or validation payloads.

## Query semantics

All timestamps include a timezone. Comparisons use millisecond instants. The two clocks allow a late-arriving report to describe an earlier date. knownAt limits retrieval and recorded conflict knowledge. at tests applicability. The default start for ordering applicability is observation time, falling back to retrieval when unknown. KW-303 validity takes precedence and cannot be combined with a second interval. Optional effectiveFrom or expiresAt allow open-ended observations. An explicit end is exclusive.

| Response | Meaning |
| --- | --- |
| history | Retained confirmed observations known by the retrieval cutoff, including previous revisions and expired reports. Newest observation first, with retrieval fallback, then retrieval and stable ID/revision tie breaks. |
| latest | Most recent applicable report excluding stale, disputed and replaced entries. Unknown values retain their status. A report with unknown validity can still be the latest report. |
| latestIndependentlyVerified | Same eligibility with explicit independent verification. Null when none qualifies. |
| validAt | Effective records with at least one explicit validity boundary. An age-based freshness warning can coexist with validity. |
| stale | Otherwise applicable records expired by at or older than optional staleBefore. No universal age threshold is assumed. |
| conflicts | Different known values with overlapping explicit validity and matching claim and pricing context, plus unresolved recorded disagreements between current references. Resolution closes a recorded disagreement. Discrepancies in still-active values remain visible until the observations change. |
| withdrawn | Minimal revision and retrieval markers. No withdrawn content, source text or contributor details. |

Filter by claimKey for a single attribute. Without it, latest spans the category. A latest result does not adjudicate conflicts. Inspect conflicts before presenting a conclusion.

## Changes and advertised rents

documentedChanges requires a supersession link, comparable known values, different values and an ordered effective start. A correction alone never creates a change. advertisedRentTrends contains chronological recorded asking prices, including historical expired reports, in integer minor units. Only explicitly advertised listing money with known observation time, period and basis enters the series. Separate claim keys, currencies, periods and bases stay separate. Fixed-contract quotes lack comparable duration here and are excluded. Points retain evidence references. The service does not calculate achieved rents, interpolate gaps or infer a tenancy from an unavailable listing.

## Withdrawal, correction and deletion

A withdrawal revision hides the entire evidence ID even for earlier knowledge cutoffs. Retention expiry uses current wall time and suppresses the entire ID including withdrawal markers. Earlier values of corrected records remain in restricted history for review. Consumers must use the current projection for current claims. If correction requires erasure, redact or remove the affected source material in storage and invalidate dependent results. Do not rely on a historical query to enforce deletion.

The projection retains no cache or additional foreign keys. Rebuild after access changes, deletion, withdrawal or correction. Remove dependent data through the existing authorised lifecycle and invalidate any downstream caches. Source IDs and revisions allow privileged provenance lookup without embedding raw addresses, source URLs or original evidence in the response. Normalised text remains potentially sensitive.

## Validation

Run `npm run typecheck`, `npm run test:unit` and `npm run test:integration`. Synthetic cases in apps/web/tests/unit/property-timeline.test.ts exercise independent clocks, interval boundaries, repeated events, conflicts, corrections, supersession, withdrawal, expiry, privacy and price separation. These are snapshot tests of the service's behaviour using synthetic records. No live database retrieval or external provider is involved.
