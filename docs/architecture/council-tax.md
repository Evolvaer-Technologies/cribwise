# Council tax intelligence (KW-504)

The Homes Passport Council tax panel hosts the scenario selector. No standalone KW-408 implementation was present. The selection stays in component memory and starts with liability unconfirmed. No account profile is inspected. Household composition, contributions and personal bills stay outside the property evidence model.

## Two separate sources

The server adapter accepts authorised, scoped extracts. No provider or council is enabled at startup. The [band checker](https://www.gov.uk/council-tax-bands) and [local council finder](https://www.gov.uk/find-local-council) are manual confirmation links. They are not scraping targets. Confirm access, permitted purposes, retention, attribution and redistribution independently for both feeds in the [licensing register](provider-licensing-register.md).

1. Supply a bounded property extract to `lookupBand`. Require a registered UPRN, jurisdiction, level, exact unit for dwellings and a matching building and street address including postcode. A room cannot inherit the building's assessment. Conflicting results require manual review.
2. Supply a separate authority rate table to `lookupCharge`. Match the jurisdiction, billing authority, parish or other local precept area, band and financial year. Use the final annual total including applicable precepts. Parish amounts can vary within one council, as illustrated by [Stafford's 2026/27 guide](https://www.staffordbc.gov.uk/sites/default/files/cme/DocMan1/Council_Tax_and_NNDR/Your-Council-Tax-Explained-2026-2027.pdf). Never substitute an average Band D charge. Use "none" only when no local precept applies and null for unknown. An unmatched charge leaves the band visible.
3. Use `councilTaxProvider({ year, observedAt, version, licence, bands, charges })` through the [authorised KW-501 worker](data-providers.md). Use the actual extract observation timestamp. Scope provider IDs to the requested financial year in the worker allowlist. The licence must reflect the most restrictive terms of both feeds. Bump the version after corrections. Use one property and relevant council rows per request, avoiding whole-country scans.

Both inputs use the same jurisdiction, authority, precept and band fields. Band rows carry identity and bandRecord. Charge rows carry year and charge. Each source has an independently assigned verification state, public-safe source name and reference, and inclusive from and exclusive until dates. Charge includes annual GBP minor units. See the [synthetic dataset](../../apps/web/tests/integration/council-tax.test.ts). The versioned CT1 Passport projection omits the address, unit and UPRN. Never use internal account identifiers or personal bill references in public source labels. Existing publication approval remains required.

## Scenario rules

The initial guidance review covers the financial year from 1 April 2026 through 31 March 2027. Rules are planning assumptions and have no formal legal or council sign-off.

| Version | Coverage | Guidance reviewed |
| --- | --- | --- |
| eng-2026-27-v1 | England A–H | [Council tax liability and disregards](https://www.gov.uk/council-tax/who-has-to-pay) and [qualifying students](https://www.gov.uk/council-tax/discounts-for-full-time-students) |
| wls-2026-27-v1 | Wales A–I | [Welsh discounts, exemptions and disregards](https://www.gov.wales/council-tax-discounts-disregards-exemptions-and-reductions) and [Welsh band list](https://www.denbighshire.gov.uk/en/council-tax/property-bands.aspx) |

One counted adult models a possible 25% reduction. All adults disregarded models a possible 50% reduction. A qualifying full-time student household models a possible exemption. These options are mutually exclusive. Never infer an exemption from one student or landlord liability from sharing a property. Confirm who pays, whether an application is needed, and any rent inclusions or caps with the council and landlord. No automatic support for Scottish rules, Northern Irish rates, premiums, disability adjustments or means-tested reductions. Additional years require a fresh guidance review before applying reductions.

## Calculations

Use `councilTaxEstimate(snapshot, { scenario, shares, bill })` from the contracts workspace. Standard charges require full financial-year coverage. Disputed or superseded records cannot support a standard estimate. Unconfirmed liability leaves the separate annual and monthly cost unknown. A covered landlord or rent-included scenario sets only the additional tenant budget to zero. It preserves the property's standard charge. A new council decision or tenancy change requires recalculation.

Round annual scenario amounts half up to pennies. Use the shared money conversion for the monthly equivalent and weighted allocation for annual household contributions. Allocation is a proposed split, independent of statutory responsibility. The optional private bill contains a source evidence revision and dates with GBP amounts. Supply the actual instalments, which must reconcile to the annual scenario within the selected year. The engine never creates due dates from monthly averages. [Official payment guidance](https://www.gov.uk/council-tax/paying-your-bill) explains that payment schedules can differ. Part-year changes, arrears and carry-forward credits require separate confirmation.

Run npm run test:unit and npm run test:integration. Fixtures are synthetic. The tests exercise the provider boundary, household calculations and panel without sending private data to a council.
