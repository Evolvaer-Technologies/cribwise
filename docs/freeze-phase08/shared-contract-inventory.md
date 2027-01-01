# Shared contract inventory

| Contract | Purpose | Freeze status |
|---|---|---|
| `property.ts` | Canonical property identity and targets | Keep |
| `property-passport.ts` | Passport facts, offers, evidence and missing sections | Keep |
| `property-timeline.ts` | Temporal observations and documented changes | Keep |
| `rental-offer.ts` | Offers and price periods | Keep |
| `housing-intent.ts` | Housing intent lifecycle and search filters | Keep |
| `housing-search.ts` | Search interpretation and filters | Keep |
| `pulse.ts` | Pulse drafts, records, public projections, positions and watching | Review against live backend |
| `professional-analytics.ts` | Professional events, metrics, demand and reports | Preview-only |
| `growth.ts` | Existing opt-in product growth events | Keep; do not expand with private fields |
| `living.ts` | Living and residence contracts | Keep |
| `true-cost/*` | Deterministic affordability calculations | Keep |
| `financial.ts` | Minor units, periods and financial primitives | Keep |
| `evidence.ts` | Verification, freshness and evidence provenance | Keep |
| `database.generated.ts` | Generated database shape | Do not edit manually |

No duplicate financial engine, canonical property identity or Pulse status identity should be introduced during backend integration.
