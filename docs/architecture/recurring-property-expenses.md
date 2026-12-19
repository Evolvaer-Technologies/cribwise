# Additional recurring property expenses

KW-508 accepts an authorised extract of parking permits, separately rented parking, communal utilities, applicable service charges or other recurring property obligations. Check applicable local rules, the tenancy agreement, who pays, the billing period and whether the service is already covered. [English tenant guidance](https://www.gov.uk/guidance/tenant-fees-act-2019-guidance-for-tenants) is one starting point for England. The estimator does not determine legality. No legal conclusions are extrapolated to other jurisdictions.

## Input and privacy

Use expenseProvider with a preselected [service extract](water-intelligence.md). Specify approved source, reference, observation time, expiry, geographic precision, caller-authorised target and licence. Listing-only data must keep liability unconfirmed and payment unknown. Any payment or responsibility decision requires the privateScopeId of the authorised owner scope. The provider registry checks that binding before cache lookup and again before ingestion. PostgreSQL also restricts personal sources to private scopes. Keep personal documents, URLs containing credentials, names, meter numbers and contract references out of display fields.

Preserve a stable UUID for each obligation across imports and corrections. The same obligation must have the same identifier across feeds. Do not create new IDs for repeated advertisements. Labels alone cannot determine whether two charges are identical. Mark includesWater only if the charge covers the complete water and wastewater obligation. Resolve partial coverage manually. A confirmed decision is a budgeting input, separate from independent evidence verification.

## Cost integration

Call passportServiceCosts(passport.facts, asOf, coveredKeys) on the authorised current Passport for one target. Supply an ISO timestamp and stable obligation IDs already counted elsewhere. The reserved key "water" represents combined household water charges. History is for display and must never be passed as current facts. Use the shared RecurringExpense output in a cost calculation once. Annual and monthly subtotals are alternate representations of those same records.

The adapter excludes stale, disputed, unknown, included, landlord-paid, unconfirmed and advertised fees from the additional cost calculation. It requires explicit renter responsibility, separate payment, private evidence and property-level precision. The caller must confirm that spending applies to the whole household. Identical repeats count once. Conflicting amounts for a stable obligation are excluded and returned in conflicts. Unresolved records are listed separately. Missing costs do not imply free services. The subtotal is independent of rent, deposit, energy and tax. The existing listing bills field has no detailed breakdown, so the Passport never adds this subtotal to it automatically.

## Storage and operation

Apply migration 010 after 009 in a disposable or staging environment before enabling the new Passport fields. Private worker jobs use the existing registry, provider rights gate, identity checks and append-only observations. No providers are registered at startup. No live data, extraction or external credentials are needed for tests. The current Passport expression accepts up to 1,024 escaped characters. Repeated charge fields are compacted into ordered tuples for display. The evidence record retains the complete validated data. Oversized payloads fail closed. On provider failure retain previous history and investigate the source before retrying.

Run npm run test:unit, npm run test:integration, npm run test:migrations and npm run test:db. The isolated database test checks simultaneous private service records, the historical view and cross-account denial. Review the [licensing register](provider-licensing-register.md) before adding source data.
