# KW-305 · Property identity resolution

**Version kw-305.1 · Suggestion only**

The [property-core workspace](../../packages/property-core/index.ts) compares already-authorised property identity projections. It has no database client, network access, UI integration or merge operation. Even exact matches require review. No canonical property feature flag is enabled.

## Usage and privacy

```ts
import { createIdentityResolver, type IdentityRecord } from "@evolvaer/property-core";

export function suggest(allowed: IdentityRecord[], subject: IdentityRecord) {
  const resolve = createIdentityResolver(allowed, {
    trustedRegistryNamespaces: ["demo-registry"], // Synthetic example only
  });
  return resolve(subject);
}
```

Build once per authorised snapshot and reuse for lookups. Discard the index when data, authorisation or membership changes. Project the [property hierarchy](../architecture/property-database.md) into one record per building, dwelling or room. Use a stable ID and matching scopeId, visibility, origin and level from trusted storage. A room label identifies a room within a parent dwelling. Provide a comparable parentUnit label when available. Do not use a record's own UUID as evidence of its linked counterpart. Derive confirmation and reliability separately from reviewed evidence. No registry namespace is trusted by default. Only allowlist namespaces which uniquely identify the entity at the requested level. Building-only registry identifiers cannot establish that two rooms are the same.

The index separates scopes, owner, group or policy IDs, entity levels and demo versus non-demo origins. The schema rejects incompatible private and shared origin scopes. Records with the subject's ID are excluded. Duplicate IDs in the indexed snapshot are rejected. This partitioning supplements authentication and RLS. Never construct an index from inaccessible records or allow arbitrary clients to choose scope, trusted namespaces or confirmation flags.

The result contains mode, candidates and truncated. Each explanation gives a candidate UUID, version, decision, recommended action, deciding reason, score, feature values, matching and missing feature names, and blocking or non-blocking contradictions. It omits source identifiers, addresses, precise distances and coordinates. Keep the result within the same permission boundary because candidate IDs and agreement signals are sensitive too.

## Deterministic pipeline

1. [Normalisation](../../packages/property-core/normalise.ts) validates the KW-301 projection, applies Unicode NFKC, case folding and whitespace cleanup, removes postcode spaces and expands final street abbreviations rd, st, ave, ln and cl. Unit prefixes such as Flat and Room are removed. Unit punctuation and leading zeros are retained. Namespaced external identifiers preserve their source strings. Source records remain unchanged.
2. [Retrieval](../../packages/property-core/retrieval.ts) builds inverted indexes on kind/namespace/value, building identifier, street with building number or name, that address with unit, street with locality, postcode and geographic cell. Earth-centred Cartesian cells have 100 m sides. The query probes its cell and 26 neighbours, including across the longitude seam. The grid retrieves candidates and does not imply an exact distance.
3. Candidate lists are visited shortest first and deduplicated. Stable UUID order breaks ties within buckets. A lookup scores at most 100 candidates. A further unique candidate sets truncated. Re-query with more specific evidence before relying on an incomplete result. Index construction sorts once and does not perform pairwise comparisons. A true match without any shared retrieval key can be missed.
4. [Feature extraction](../../packages/property-core/features.ts) uses exact categorical agreement, multiset character bigram Dice similarity for streets, and spherical distance plus both reported accuracy radii for proximity. Unknown measurements contribute no credit. Unspecified accuracy adds no radius. High precision and reliability scores indicate evidence quality, independently of factual agreement.
5. [Scoring](../../packages/property-core/scoring.ts) multiplies each signal by its weight, rounds the sum, deducts 12 per contradiction and clamps to 0–100. Missing signals are null and never increase the weights of other fields. Scores are heuristic points, not calibrated probabilities.

| Signal | Maximum points |
| --- | ---: |
| Trusted registry identifier | 85 |
| Street similarity | 25 |
| Building number | 20 |
| Postcode and unit label | 15 each |
| Building name and building identifier | 10 each |
| Proximity within 25 m, half credit through 100 m | 7 |
| Locality, parent unit, address precision and source reliability | 5 each |
| Floor and physical type | 4 each |
| Bedrooms and bathrooms | 2 each |

Precision uses the lower of the two levels, with full credit for building or unit, half for street and none for coarser levels. Reliability uses the lower supplied rating, with full credit for high, half for medium and none for low. Missing ratings contribute no points. Country and confirmed unit agreement act as decision conditions without extra points.

### Decision order

[Contradictions](../../packages/property-core/contradictions.ts) take precedence over the [decision thresholds](../../packages/property-core/decisions.ts). Results sort by decision priority, descending score and candidate ID. A high numeric score never overrides a blocking condition.

| Decision | Conditions | Action |
| --- | --- | --- |
| contradictory_identity | Different confirmed unit labels, parent units, building numbers, countries or IDs in the same trusted registry namespace | Block matching |
| no_match | Different locality and postcode without trusted registry agreement, or insufficient evidence after the rules below | Keep separate |
| exact_match | Trusted registry agreement, no contradictions and confirmed unit agreement for a dwelling or room | Review identity |
| strong_candidate | At least 70 points, no contradictions, building or unit precision, no explicit low reliability, confirmed units where relevant and matching parent for rooms | Review identity |
| possible_match | Registry agreement with uncertainty, or at least 35 points with specific address evidence | Request more evidence |

A strong candidate must also share a building number, name or identifier, reach 0.75 street similarity and agree on postcode or locality. Possible address evidence requires street similarity of at least 0.65 or agreement on both building number and unit. A postcode or map pin alone never suffices. Non-blocking disagreements include mismatched floor or room counts, a street similarity below 0.65 and coordinates farther apart than 500 m plus both accuracy radii. Missing unit information never counts as agreement. No retrieved candidate is a separate retrieval outcome, not proof of a different identity.

## Initial evaluation

Run the [labelled synthetic cases](../../apps/web/tests/unit/property-identity.test.ts) from the repository root after npm ci.

```sh
npm run test:unit -- --reporter=verbose
```

Each of 22 labelled pairs is queried against its counterpart and an unrelated distractor. Labels are split evenly between the same entity and different entities. The evaluation counts exact and strong suggestions as positives. Possible matches and retrieval misses are unresolved. A true pair below the suggestion threshold counts as a false negative, including unresolved true pairs.

| Ground truth | Exact | Strong | Possible | No match | Contradiction | Missed retrieval |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Same entity | 1 | 5 | 3 | 1 | 0 | 1 |
| Different entities | 0 | 0 | 2 | 3 | 6 | 0 |

| Metric | Result |
| --- | ---: |
| Retrieval recall | 10/11 (90.9%) |
| Suggestion precision | 6/6 (100%) |
| End-to-end recall | 6/11 (54.5%) |
| False matches | 0/11 different pairs |
| False negatives | 5/11 true pairs |
| Unresolved cases | 6/22 (27.3%) |

The six positive suggestions covered an authoritative ID, formatting, spelling variation, a named building, an identified flat and a room within a shared house. Missing flat labels, missing room parent and an address without locality or postcode required more evidence. A postcode-only true pair fell below threshold. A true counterpart without any shared key was never retrieved. Two negative pairs remained possible because the units were indistinguishable or floors disagreed. A conflicting confirmed unit blocked even a matching registry ID.

The first evaluation exposed a repeated address in two cities. Adding the locality-plus-postcode disagreement rule changed that case from possible to no match. These examples informed the rules and are a regression set, not independent validation. Zero observed false matches on six suggestions cannot establish production precision. Additional tests exercise dense buckets, antimeridian proximity, partition boundaries, input preservation, source reliability and contradictory room counts. The 100-candidate limit can omit ties in dense developments. Validate independently labelled addresses, international formats and large shared buildings before considering any expansion beyond review.
