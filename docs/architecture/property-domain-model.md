# KW-301 · Shared property domain model

The [contracts workspace](../../packages/contracts/index.ts) exports each TypeScript type and its matching runtime schema, for example `Property` and `PropertySchema`. Zod is pinned directly in the workspace because the repository had no standalone runtime schema library. Types are inferred from strict schemas. Use `.safeParse(input)` at an untrusted boundary or `.parse(input)` when invalid inputs should throw. Neither form generates IDs or queries a database.

## Entities and ownership of facts

| Contract | Meaning |
| --- | --- |
| Property | Building-level root with a stable ID, origin, physical form, occupancy and optional units. A root can represent a partially described imported home. |
| PropertyUnit | A dwelling or room within the property. A dwelling can contain rooms. Rooms are leaves and can also belong directly to the building when the intermediate dwelling is unknown. |
| PropertyAddress | Optional structured location with explicit precision and optional source data. |
| PropertyIdentifier | External string value scoped by namespace and kind. Retains leading zeros. |
| RentalOffer | Terms targeting one entity. Its ID is independent of the property ID, so two offers can describe the same room. |
| PropertyAttribute | Named fact with a status and a typed value when known. |
| PropertyEvidence | Source reference, original JSON, target, capture time, verification and confidence. |
| PropertyObservation | A targeted attribute recorded at a known or explicitly missing observation time, backed by one or more evidence IDs. |
| PropertyInsight | A dated summary with evidence links, optional observation links and a confidence assessment. |
| PropertyMatchCandidate | A proposed relationship between distinct IDs at the same level, with reasons, evidence and confidence. Validation never merges entities. |

### Identity and hierarchy

Allocate lowercase UUIDs once at creation and retain them across imports and edits. External registry numbers, provider keys, building names, postcodes, comparison sides and array positions are unsuitable as internal identities. A property tree rejects duplicate IDs, including collisions between sibling dwellings and their rooms. Child placement expresses parentage. Origin on the root covers its embedded units. Separately sourced claims and offers carry their own origin.

A target consists of an ID and a level of `building`, `dwelling` or `room`. A room observation applies only to that room. Do not silently promote it to the building. Use `containsTarget` after parsing both records to verify membership. A standalone schema can check structure, but only the caller can resolve external references, ensure global uniqueness, verify source authenticity and enforce access rights.

```ts
import { PropertySchema, PropertyObservationSchema, containsTarget } from "@evolvaer/contracts";

export function validateObservation(home: unknown, claim: unknown) {
  const property = PropertySchema.parse(home);
  const observation = PropertyObservationSchema.parse(claim);
  if (!containsTarget(property, observation.target)) {
    throw new Error("Observation target is outside this property.");
  }
  return observation;
}
```

### Accommodation and terms

Physical forms include detached, semi-detached and terraced houses, flats, apartments, studios, bungalows, apartment buildings and purpose-built student accommodation. Rooms use the room unit level. Use `other` for a known form outside the vocabulary and `unknown` for an undetermined form. Keep the source wording in `original`.

Occupancy can describe one household, a shared house, a shared flat, a shared room or communal living. HMO status is a separate optional boolean field with explicit missing states. Never infer HMO status from headcount or a room advert. No student status, university, household size or relationship is required.

An offer specifies whole property, whole unit, private room, shared room, other or unknown. Rent records the amount, uppercase three-letter currency code, period (week, month or year) and basis (property, room, person or unknown). A private room can have a per-person price. Contract length uses a positive integer and explicit day, week, month or year unit. No default duration, exchange rate, conversion or financial ranking is applied.

### Location and missing information

An omitted address means no address record was supplied. Use `{ precision: "unknown" }` if precision cannot be established. A partial address such as `{ precision: "locality", locality: "Lagos" }` needs neither country nor postcode. Declared street, locality, region, country, postcode, building or unit precision requires the corresponding detail. No UK postcode format is assumed. Coordinate pairs use latitude and longitude in decimal degrees with optional non-negative accuracy in metres. Precision describes supplied specificity only. Coordinates do not establish verification.

| Field status | Interpretation |
| --- | --- |
| known | A typed value is required, including legitimate zero or false. |
| unknown | The value has not been established. |
| unavailable | The information cannot currently be obtained or was withheld. |
| not_applicable | The fact does not apply to this entity. |

The last three states reject a normalized value. All four can retain the original JSON, including raw text, null and ambiguous amounts. Omission of an optional field makes no claim about why it is absent. Examples of valid attribute values follow.

```json
[
  { "key": "floor_area", "value": { "status": "known", "value": { "amount": 26.5, "unit": "m2" }, "original": "26.50 sq m" } },
  { "key": "garden", "value": { "status": "known", "value": false } },
  { "key": "deposit", "value": { "status": "unavailable", "original": "Ask agent" } },
  { "key": "lift", "value": { "status": "not_applicable" } }
]
```

Numeric measurements require explicit units. Supported units are m, km, ft, m2, ft2, minutes, count, percent, dB and kWh. Counts are non-negative safe integers. Percentages are bounded from 0 to 100. A measurement's suitability for a particular attribute key remains a domain decision.

### Evidence and compatibility

Origin follows the [data origin policy](data-origin-policy.md). Verification, confidence (0–1 when known), capture time, observation time and permissions remain independent. Timestamps require an ISO date and time with UTC or an explicit offset. Preserve source material only when authorized. Raw data may contain precise locations or private information. Keep it out of public comparisons, logs and analytics. Never accept a client-supplied origin as permission to publish.

The existing [PublicComparison and PublicOption](../../packages/contracts/public-comparison.ts) definitions and package import path are unchanged. The opt-in `offerFromPublicOption(option, { id, origin, target })` adapter copies only rental terms, preserving the source rent, bills and contract weeks without conversion. The caller supplies a durable offer identity and resolved target. Missing fields become unknown. Free-text room labels never establish occupancy, pricing basis or offer type. Invalid known terms fail validation. There is no automatic public projection, migration, ingestion or change to existing comparison callers.

Run `npm run typecheck` and `npm run test:unit` at the repository root. The [domain tests](../../apps/web/tests/unit/property-domain.test.ts) exercise all ten contracts, nested identities, invalid input, missing states and legacy comparison fixtures.
