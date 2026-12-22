# Internationalisation and market approval

**Decision for KW-2601–2614** — retain existing UK functionality. No additional jurisdiction has an approved launch assessment. The coverage below describes repository integrations. Live availability, legal suitability, provider rights and commercial viability need separate checks for each expansion.

## Operational boundary

Use a trusted jurisdiction associated with the property, workplace or server deployment. A language tag, a currency, a postcode pattern and a user's device region cannot establish coverage. The shared registry in packages/contracts/uk-market.ts recognises the existing UK codes and aliases only. Unknown markets return unavailable through capability(). An available calculation requires its own validated inputs. Limited coverage means that a provider match, permission or other evidence is still needed. The older enrichment API retains its ineligible response for incompatible targets.

| Work | Current implementation and limits |
| --- | --- |
| KW-2601 | Versioned jurisdiction, assessment and capability schemas in markets.ts. Parsing a record cannot register a market. |
| KW-2602 | Explicit UK lookup and capability states. Missing subdivision leaves England and Wales evidence unavailable. |
| KW-2603 | Integer minor units and direct rational rounding. Currency formatting preserves the minor fraction. No currency conversion. |
| KW-2604 | Layouts select ordered structured address fields. Partial output is labelled. Coordinates, raw originals and internal IDs stay out of display. |
| KW-2605 | Length and area conversion preserve dimension. Unsupported units and missing observations have no calculated result. |
| KW-2606 | Rent schedules specify counts per comparison year. UK uses 52 weeks and 12 months. Use explicit dates for a contract. Preserve the advertised amount for every conversion. |
| KW-2607 | UK address resolver and localIdentity validate scope before provider lookup. A postcode alone cannot establish a dwelling. |
| KW-2608 | Existing domestic EPC provider requires a matching jurisdiction and property. No inferred rating for missing evidence. |
| KW-2609 | Existing council tax adapter uses matched band, charge area and financial year. An absent charge is unknown. |
| KW-2610 | Migration 102 returns the stored workplace country separately. Shift matching checks it before sending a transport request. Both legs retain their own timestamps and evidence quality. |
| KW-2611 | The existing UK document endpoint extracts private wording. Matches remain limited and cannot establish legal rights. |
| KW-2612 | Typed messages resolve by locale, language and English fallback. The rent tool is the first consumer. No full translated interface ships. |
| KW-2613 | The UK commercial configuration filters web catalogue prices and checks GBP and permitted billing intervals before payment. Server terms, provider verification and central grants still apply. |
| KW-2614 | Assessment contract, rollout gates and regression checks below. |

## Coverage and rights review

| Area | Existing integration | Evidence needed before expansion |
| --- | --- | --- |
| Property identity | UK postcode and UPRN adapter with provider-dependent matches | Licensed address dataset, permitted lookup, unit precision, ambiguity rate, retention and attribution |
| Energy | England and Wales adapter for eligible records | Local scheme definition, coverage, validity, supersession and reuse rights |
| Housing charges | England and Wales matched records and scenarios | Authoritative charge and area sources, periods, liability review and missing-record behaviour |
| Transport | Configured provider only, route and time dependent | Journey coverage, update latency, fare rights, timetable and real-time licences, permitted origin processing |
| Tenancy | Private uploaded text, no official determination | Document permissions, retention, language quality, jurisdictional review and deletion tests |
| Commerce | UK web catalogue with provider-verified prices | Currency exponent, settlement, recurring terms, taxes, receipts, refund handling and store eligibility |

These entries describe adapter scope. Each production source still needs an approved licence, configuration, scope authorisation and suitable freshness. Restricted rights, absent data and estimates must never become verified facts. Formatting examples for EUR, JPY and KWD exercise display only.

## Decision record and rollout

1. Store a reviewed assessment in the organisation's approval records. Validate its metadata with feasibilityAssessment. Include jurisdiction, reviewer, timestamp, decision, named capabilities and references to four reviews. Require a reviewer to verify the referenced material independently. The schema cannot authenticate approval.
2. Measure representative urban and rural coverage, unit match accuracy, missingness, source age and estimate error. Record rights for display, storage, commercial use, derived output, redistribution, attribution and deletion per provider. Recheck on licence changes.
3. Record demand and willingness to pay, expected paid accounts, acquisition and support costs, provider minimums, per-request cost, settlement and refund costs. Calculate contribution per customer in one currency and test low-volume and high-usage scenarios. With no reviewed figures, feasibility remains undetermined.
4. Obtain local review of privacy, lawful processing, transfers, document handling, accessibility, housing information, consumer terms, tax treatment and payment channels. Record owners, limitations and review dates. No local rule or official evidence is implied by the formatting profile.
5. After explicit approval, use a separate reviewed change for the exact market and capabilities. Keep all other capabilities unavailable. Require licensed fixtures, translation review, isolation checks, expiry and withdrawal tests, and a rollback rehearsal before enabling traffic. A pending, expired or revoked review blocks launch.

## Validation and compatibility

Apply migration 102 before updating the web application. It retains the existing RPC signature and adds countryCode to the JSON result. Older web code ignores the extra key. Rolling back the application can leave the migration in place. Missing country data fails closed in the updated route.

Run npm run typecheck, npm test, npm run test:mobile, npm run bundle:mobile, npm run test:migrations and npm run test:db. The market suite uses synthetic arithmetic and address layouts. Existing tests cover UK address matching, EPC, council tax, transport, checkout and tenancy. No live foreign provider, payment or legal review is part of this validation.
