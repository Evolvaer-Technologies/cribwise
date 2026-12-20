# Domestic Energy Performance Certificates (KW-502)

## Scope and access

The [MHCLG data service](https://get-energy-performance-data.communities.gov.uk/) supplies historical domestic EPC data for England and Wales. It is separate from the [individual certificate register](https://www.gov.uk/find-energy-certificate). Missing results cannot establish that a property lacks a certificate. Scotland, Northern Ireland, commercial assessments and display certificates are outside this adapter.

The [developer guidance](https://get-energy-performance-data.communities.gov.uk/guidance/energy-certificate-data-apis) requires GOV.UK One Login to obtain a bearer token. Inject it into the server worker from a secret store. Never use a public environment variable or pass a token to the browser. The [technical reference](https://get-energy-performance-data.communities.gov.uk/api-technical-documentation) specifies a limit of 6,000 requests per five minutes per IP and token combination. Count search and each detail call separately.

The adapter is **disabled**. No live token, production registry registration, deployment hook or migration is included. The KW-501 registry rejects pending review, restricted retention and mandatory display credit. Enabling credentials alone cannot bypass those checks. Do not remove these requirements to enable a deployment.

## Rights and privacy review

Under the [licensing restrictions](https://get-energy-performance-data.communities.gov.uk/guidance/licensing-restrictions), non-address fields including UPRNs fall under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Commercial reuse, adaptation and redistribution require compliance with the licence including attribution. The Passport credits MHCLG and links the licence. Further exports must carry the attribution too.

Address lines and postcodes are subject to separate Ordnance Survey and Royal Mail terms. Energy-efficiency information for rental decisions is a listed purpose. Sharing permitted address data requires the accompanying copyright and database-right notice. Other purposes can require separate permission. The adapter only compares these fields in memory and excludes them from evidence, Passport projections and logs. Do not use the response as a general address directory.

[MHCLG data protection guidance](https://get-energy-performance-data.communities.gov.uk/guidance/data-protection-requirements) treats address-level performance records as personal data. Removing street fields alone does not anonymise certificate numbers or linked properties. Before activation document the processing basis, notice, retention and erasure policy, removal and correction handling, display and downstream attribution controls, shared quota enforcement and approval in the [register](provider-licensing-register.md). Validate a permitted sample in isolation. Zero minor units is a planning estimate per call, with no billing integration.

## Worker and identity

Use the [KW-501 worker boundary](data-providers.md) with domesticEpc(token) and the epc attribute after approval. Authorise scope, identifier disclosure and write access per job. The adapter opts in to local address matching. The existing registry identifier must have namespace uprn and an exact positive decimal reference. Country must be England, Wales, GB-ENG or GB-WLS. The PostgreSQL reader can resolve these from the region for a UK country. GB alone is insufficient.

1. Search [domestic certificates](https://get-energy-performance-data.communities.gov.uk/api-technical-documentation/search-certificates) by UPRN alone. The [UPRN guidance](https://get-energy-performance-data.communities.gov.uk/guidance/unique-property-reference-numbers) warns about erroneous and changing identifiers.
2. Compare the returned UPRN, postcode and complete ordered building and street fields with the canonical address. Require unit precision and a matching label for a dwelling. Permit flat, apartment and unit prefixes. Never inherit a building result for a room. Fail closed on incomplete identity, conflicting rows, duplicate numbers, tied newest dates or incomplete pagination. This deliberately misses some valid spelling variants.
3. Order by registration date and retrieve up to five [certificate details](https://get-energy-performance-data.communities.gov.uk/api-technical-documentation/fetch-certificate-data) by number. Check identity again, domestic assessment type, date and returned certificate number when supplied. A failed or inconsistent detail prevents the batch from being stored. Unsupported schemas remain unavailable.
4. Use a single KW-501 attempt with a 6.5 second deadline, two concurrent batches and 20 batches per minute per registry. At most one search and five details are requested, each capped at 256 KiB. The worker should back off on failure. No redirects, persistent HTTP cache or postcode fallback.

## Evidence and display

The adapter follows the [government JSON samples](https://github.com/communitiesuk/epb-data-warehouse/tree/main/spec/fixtures/json_samples). SAP and RdSAP descriptions can be strings or language-wrapped values. Preserve recommendation codes where text is absent. Never infer a grade from a score. Exclude modelled financial amounts.

One append-only epc claim holds the selected certificate fields in original and an EPC1 versioned scalar for the existing Passport API. Registration day at UTC midnight is the observation date convention. Inspection is separate. The summary contains the latest assessment and up to four earlier summaries. It drops long description entries and then older summaries if necessary to fit the 1,024-character escaped scalar limit. The UI flags a shortened projection. Full selected details remain in scoped evidence. The daily cache deadline measures retrieval freshness. It does not extend certificate validity.

The existing Homes Passport Energy panel is the integration point. No separate KW-407 component was present. The panel renders recorded and potential ratings, A–G scale, dates, earlier assessments, property attributes, modelled consumption, recommendations, attribution and missing values. A supplied expiry is used when available. Otherwise [government guidance](https://www.gov.uk/selling-a-home/energy-performance-certificates) supports a ten-year age check. A younger record can still have been replaced or withdrawn. Check the individual register for current validity. Neither a grade nor modelled energy use establishes legal compliance or actual bills.

Existing authorisation and release checks still apply. An official source does not confer independent verification. Unsupported or unavailable results do not overwrite earlier evidence.

## Reproduction

Run npm run test:integration and npm run test:unit. Synthetic fixtures in apps/web/tests/integration/epc.test.ts and apps/web/tests/components/energy.test.tsx cover both schema variants, ordering, sparse and expired records, mismatches, failures, attribution and the production gate. npm run test:db covers shared ingestion in disposable PostgreSQL. No test uses a real provider credential. Live tenant configuration, schema coverage across every historic version and production retrieval remain unverified.
