# Kribwise master development backlog v2.0

Draft — 23 December 2026

80 requirements and 68 overlapping module references. Exact legacy KW mappings and estimates remain unverified. The PRD v2.0 controls priorities; release assignments are proposed. Earlier dependencies are retained as provisional and must be reconciled. Do not sum requirement and module estimates.

## Release gates

- **R0:** S1-01 reconciliation; regression, RLS, import/AI limits, flags, CI. Gate: Evidence and tests; no production changes.

- **R1A:** Passport, EPC/council tax, cost, compare, explanations. Gate: Supported sources; deterministic fixtures; restricted beta only.

- **R1B:** All ten retention capabilities; community moderation; Living privacy; groups; supported watches; approved offers. Gate: No critical defects; real data only; permission and rollback tests; approve capacity.

- **R2:** Rewards, missions, validated community evidence, adaptive intelligence. Gate: Budget and legal approval; quality, fraud and withdrawal tests.

- **R3:** Premium, employer and local business commercial pilots. Gate: Payment reconciliation, tenant isolation, willingness to pay.

- **R4:** Advanced AI, API, mobile, international. Gate: Separate business case, licensing and security approval.

## Requirements

### PRD-01 — Engineering and identity

P0 | R0 | Unreconciled

- Requirement: Preserve current routes, imports, library, groups, exports and demos through additive changes.

- Acceptance: Regression fixtures and existing links work after migration.

- Legacy reference: S1; KW-101–108, KW-301–312

- Prior dependencies: None

### PRD-02 — Engineering and identity

P0 | R0 | Unreconciled

- Requirement: Support email authentication, configured OAuth, account recovery and deletion; verify session and resource ownership.

- Acceptance: Anonymous and second-account requests cannot read private data; recovery/deletion tested.

- Legacy reference: S1; KW-101–108, KW-301–312

- Prior dependencies: PRD-01

### PRD-03 — Engineering and identity

P0 | R0 | Unreconciled

- Requirement: Import authorised HTTP(S) listing URLs and permit manual entry when extraction fails. Preserve source URL, retrieval date and editable fields.

- Acceptance: Block unsafe destinations, oversized requests and redirect bypass; blocked/monthly/ambiguous pages offer manual fallback.

- Legacy reference: S1; KW-101–108, KW-301–312

- Prior dependencies: PRD-01

### PRD-04 — Engineering and identity

P0 | R0 | Unreconciled

- Requirement: Distinguish building, dwelling, room, listing and offer; use canonical IDs and source identifiers.

- Acceptance: Two offers may refer to one dwelling; separate flats are not merged by address alone.

- Legacy reference: S1; KW-101–108, KW-301–312

- Prior dependencies: PRD-01

### PRD-05 — Engineering and identity

P0 | R0 | Unreconciled

- Requirement: Suggest ambiguous matches for review; preserve original IDs and reversible merge history.

- Acceptance: Repeated imports are idempotent; uncertain matches do not auto-merge.

- Legacy reference: S1; KW-101–108, KW-301–312

- Prior dependencies: PRD-04

### PRD-06 — Engineering and identity

P0 | R0 | Unreconciled

- Requirement: Record evidence origin, verification, visibility, source date, expiry and licence.

- Acceptance: Unknown, disputed, stale and restricted facts remain distinguishable.

- Legacy reference: S1; KW-101–108, KW-301–312

- Prior dependencies: PRD-04

### PRD-07 — Digital Property Passport

P0 | R1A | Unreconciled

- Requirement: Display property/unit/offer identity, authorised images, source links, rent, deposit, contract and availability status.

- Acceptance: User can distinguish property facts from advertised offer and private edits.

- Legacy reference: S2; KW-401–420

- Prior dependencies: PRD-04, PRD-06

### PRD-08 — Digital Property Passport

P0 | R1A | Unreconciled

- Requirement: Show financial, energy, council tax, utility, location and evidence sections; expand with connectivity, environment, community and history.

- Acceptance: Missing sections show unknown/unavailable, never fabricated zero or verified status.

- Legacy reference: S2; KW-401–420

- Prior dependencies: PRD-07

### PRD-09 — Digital Property Passport

P0 | R1A | Unreconciled

- Requirement: Provide evidence drawer, dates, assumptions, correction request and completeness indicator.

- Acceptance: Each material claim links to its eligible source; completeness is not presented as property quality.

- Legacy reference: S2; KW-401–420

- Prior dependencies: PRD-06, PRD-07

### PRD-10 — Digital Property Passport

P0 | R1A | Unreconciled

- Requirement: Save, compare and share eligible passport snapshots.

- Acceptance: Sharing preview excludes private notes, budgets and workplaces by default; revoked links cease serving data.

- Legacy reference: S2; KW-401–420

- Prior dependencies: PRD-02, PRD-07

### PRD-11 — Official data

P0 | R1A | Unreconciled

- Requirement: Retrieve or assist lookup of EPC rating, certificate date and scope from authorised sources.

- Acceptance: Ambiguous unit or unavailable provider does not create a verified match.

- Legacy reference: S3; KW-501–508

- Prior dependencies: PRD-04, PRD-06

### PRD-12 — Official data

P0 | R1A | Unreconciled

- Requirement: Support council tax band, authority, financial year, parish where relevant, charge and contribution scenarios.

- Acceptance: Assisted lookup works if no approved API; discount/exemption not assumed; liability distinct from contribution.

- Legacy reference: S3; KW-501–508

- Prior dependencies: PRD-04, PRD-06

### PRD-13 — Official data

P0 | R1A | Unreconciled

- Requirement: Support dated energy reference rates and standing charges; manual user inputs if unavailable.

- Acceptance: Gas/electricity separately calculated; EPC not treated as actual usage or tariff.

- Legacy reference: S3; KW-501–508

- Prior dependencies: PRD-06

### PRD-14 — Official data

P1 | R2 | Unreconciled

- Requirement: Enrich water, broadband/mobile, geographic and environmental attributes where licensed.

- Acceptance: Premises vs postcode precision, metering, coverage and dates visible.

- Legacy reference: S3; KW-501–508

- Prior dependencies: PRD-06

### PRD-15 — Official data

P1 | R2 | Unreconciled

- Requirement: Background enrichment uses bounded retries, cache, quotas, source-specific refresh and conflict handling.

- Acceptance: Provider failure retains labelled last-known data; older job cannot overwrite newer version.

- Legacy reference: S3; KW-501–508

- Prior dependencies: PRD-06

### PRD-16 — True Cost Engine

P0 | R1A | Unreconciled

- Requirement: Use integer minor currency units and explicit period, scope, basis, status and effective dates.

- Acceptance: Weekly/monthly/annual conversions distinguish annualised estimates from dated contractual payments.

- Legacy reference: S4; KW-601–612

- Prior dependencies: PRD-06

### PRD-17 — True Cost Engine

P0 | R1A | Unreconciled

- Requirement: Itemise rent, council tax, energy, water, broadband and other recurring expenses; support included/capped/unknown/NA.

- Acceptance: Unknown never silently becomes zero; included bills not double counted.

- Legacy reference: S4; KW-601–612

- Prior dependencies: PRD-16

### PRD-18 — True Cost Engine

P0 | R1A | Unreconciled

- Requirement: Compare compatible occupancy, currency and time horizons; show contract coverage gaps.

- Acceptance: £142 × 51 = £7,242; £146 × 44 = £6,424; seven-week gap shown, not an equivalent annual saving.

- Legacy reference: S4; KW-601–612

- Prior dependencies: PRD-17

### PRD-19 — True Cost Engine

P0 | R1A | Unreconciled

- Requirement: Separate recoverable deposit, nonrecoverable one-off charges, prepaid rent and move-in cash.

- Acceptance: Advance rent appears once in expenditure; deposit separate from recurring cost.

- Legacy reference: S4; KW-601–612

- Prior dependencies: PRD-16

### PRD-20 — True Cost Engine

P1 | R2 | Unreconciled

- Requirement: Model low/central/high scenarios, sensitivity, break-even, dated cashflow and affordability.

- Acceptance: Assumptions visible; scenarios not described as statistical confidence intervals without validation.

- Legacy reference: S4; KW-601–612

- Prior dependencies: PRD-18, PRD-19

### PRD-21 — True Cost Engine

P1 | R2 | Unreconciled

- Requirement: Include user-entered commuting costs, frequency and optional time valuation separately.

- Acceptance: Cash cost and time cost are not conflated; missing fares remain unknown.

- Legacy reference: S4; KW-601–612

- Prior dependencies: PRD-16

### PRD-22 — True Cost Engine

P1 | R2 | Unreconciled

- Requirement: Allocate household expenses using exact penny arithmetic and versioned agreements.

- Acceptance: Shares sum exactly to total; uneven shares and remainder policy tested.

- Legacy reference: S4; KW-601–612

- Prior dependencies: PRD-16

### PRD-23 — Community

P0 | R1B | Unreconciled

- Requirement: Persist posts, replies, reactions and property/area tags with audience controls.

- Acceptance: Reload retains real contributions; seeded demo data never enters real aggregates.

- Legacy reference: S5; KW-801–810, KW-901–912

- Prior dependencies: PRD-02, PRD-04

### PRD-24 — Community

P0 | R1B | Unreconciled

- Requirement: Collect structured viewing, resident and actual-cost observations; distinguish direct debit, estimate and actual expenditure.

- Acceptance: Contributor can correct or withdraw; sensitive attachments private by default.

- Legacy reference: S5; KW-801–810, KW-901–912

- Prior dependencies: PRD-23

### PRD-25 — Community

P0 | R1B | Unreconciled

- Requirement: Provide reporting, moderation, appeals, secure media and publication controls.

- Acceptance: Unapproved content cannot enrich public passport; moderator actions audited.

- Legacy reference: S5; KW-801–810, KW-901–912

- Prior dependencies: PRD-23

### PRD-26 — Community

P1 | R2 | Unreconciled

- Requirement: Extract eligible claims asynchronously with source spans, time, scope and uncertainty; resolve entities conservatively.

- Acceptance: Negation and attribution retained; AI creates candidates, not authoritative facts.

- Legacy reference: S5; KW-801–810, KW-901–912

- Prior dependencies: PRD-24, PRD-25

### PRD-27 — Community

P1 | R2 | Unreconciled

- Requirement: Corroborate, deduplicate, detect contradictions and aggregate comparable observations with sample thresholds.

- Acceptance: Conflicts remain visible; small samples suppressed; withdrawal invalidates affected projections.

- Legacy reference: S5; KW-801–810, KW-901–912

- Prior dependencies: PRD-26

### PRD-28 — Community

P0 | R1B | Unreconciled

- Requirement: Contributor reliability and feedback on contribution impact.

- Acceptance: New users neutral; popularity, payment and protected traits do not determine credibility.

- Legacy reference: S5; KW-801–810, KW-901–912

- Prior dependencies: PRD-27

### PRD-29 — Housing Intelligence Graph

P1 | R2 | Unreconciled

- Requirement: Connect canonical entities, typed relationships, evidence, validity and recorded time in PostgreSQL.

- Acceptance: Trace a derived claim to authorised source versions; no duplicate authoritative records.

- Legacy reference: S6; KW-1001–1010

- Prior dependencies: PRD-04, PRD-06

### PRD-30 — Housing Intelligence Graph

P1 | R2 | Unreconciled

- Requirement: Track dependencies, invalidation, historical versions and corrections.

- Acceptance: Changed source marks dependent projection stale; older job cannot overwrite current result.

- Legacy reference: S6; KW-1001–1010

- Prior dependencies: PRD-29

### PRD-31 — Housing Intelligence Graph

P1 | R2 | Unreconciled

- Requirement: Provide bounded domain queries and read projections, not arbitrary graph queries.

- Acceptance: Authorisation applies to entity, edge, evidence and cached projection; no indirect private disclosure.

- Legacy reference: S6; KW-1001–1010

- Prior dependencies: PRD-29, PRD-30

### PRD-32 — Housing Intelligence Graph

P2 | R4 | Unreconciled

- Requirement: Support compound structured discovery and validated rule-based insights.

- Acceptance: Missing evidence cannot satisfy a mandatory filter; unsupported claims not generated.

- Legacy reference: S6; KW-1001–1010

- Prior dependencies: PRD-31

### PRD-33 — Location

P1 | R2 | Unreconciled

- Requirement: Support manual and authorised routed journeys, multiple destinations, travel modes and schedules.

- Acceptance: Straight-line distance distinguished from network travel; exact vs approximate precision shown.

- Legacy reference: S7; KW-1101–1114

- Prior dependencies: PRD-04

### PRD-34 — Location

P1 | R2 | Unreconciled

- Requirement: Evaluate outbound and return journeys around shifts, overnight dates, timezones and buffers.

- Acceptance: No service, unknown and provider outage distinct; DST and overnight fixtures pass.

- Legacy reference: S7; KW-1101–1114

- Prior dependencies: PRD-33

### PRD-35 — Location

P1 | R2 | Unreconciled

- Requirement: Estimate fares using explicit frequency and verified eligibility; allow manual overrides.

- Acceptance: Railcard/pass restrictions and unknown fare handled; no guarantee of live price.

- Legacy reference: S7; KW-1101–1114

- Prior dependencies: PRD-33, PRD-16

### PRD-36 — Location

P2 | R4 | Unreconciled

- Requirement: Provide amenities, environmental and area comparisons with evidence.

- Acceptance: Proximity not eligibility; no safety guarantees or demographic steering.

- Legacy reference: S7; KW-1101–1114

- Prior dependencies: PRD-33

### PRD-37 — Individual decisions

P1 | R2 | Unreconciled

- Requirement: Capture explicit requirements, budget, preferences, weights and destinations; allow reset.

- Acceptance: Mandatory constraints evaluated as satisfied, violated, unknown or NA.

- Legacy reference: S8; KW-1201–1212, KW-1301–1314

- Prior dependencies: PRD-02

### PRD-38 — Individual decisions

P1 | R2 | Unreconciled

- Requirement: Score comparable options with transparent methodology; separate suitability from evidence coverage.

- Acceptance: Unknown mandatory constraint not treated as satisfied; show reasons and trade-offs.

- Legacy reference: S8; KW-1201–1212, KW-1301–1314

- Prior dependencies: PRD-37, PRD-18

### PRD-39 — Individual decisions

P2 | R4 | Unreconciled

- Requirement: Support Pareto alternatives, scenarios and versioned preference adaptation.

- Acceptance: User confirms suggested changes; no inference from protected characteristics or private unrelated data.

- Legacy reference: S8; KW-1201–1212, KW-1301–1314

- Prior dependencies: PRD-38

### PRD-40 — Households

P0 | R1B | Unreconciled

- Requirement: Preserve private groups/invites and add persistent shortlists, roles and shared requirements.

- Acceptance: Removed member loses future access; private profile remains private even from owner.

- Legacy reference: S9; KW-1401–1416

- Prior dependencies: PRD-02

### PRD-41 — Households

P1 | R2 | Unreconciled

- Requirement: Support equal/custom expense proposals, combined affordability and explicit member agreement.

- Acceptance: Unknown budget not unlimited; proposal changes invalidate approvals; no contractual liability claim.

- Legacy reference: S9; KW-1401–1416

- Prior dependencies: PRD-40, PRD-22

### PRD-42 — Households

P0 | R1B | Unreconciled

- Requirement: Persist ballots, votes and explicit decision records separately from suitability.

- Acceptance: Ballot version and eligible voters fixed; abstention distinct; no automatic final decision.

- Legacy reference: S9; KW-1401–1416

- Prior dependencies: PRD-40

### PRD-43 — Households

P0 | R1B | Unreconciled

- Requirement: Add private discussions, viewings, checklists, fairness-aware optimisation and conflict resolution.

- Acceptance: Private budgets/workplaces not inferred from small-group outputs; no automatic relaxation of requirements.

- Legacy reference: S9; KW-1401–1416

- Prior dependencies: PRD-41, PRD-42

### PRD-44 — AI and proactive intelligence

P0 | R1A | Unreconciled

- Requirement: Explain facts, costs, uncertainty and next steps using deterministic templates first.

- Acceptance: Works without AI key; exact amounts and periods preserved; evidence references visible.

- Legacy reference: S10; KW-1501–1526, KW-1601–1618

- Prior dependencies: PRD-09, PRD-18

### PRD-45 — AI and proactive intelligence

P2 | R4 | Unreconciled

- Requirement: Contextual assistant uses authorised typed tools and retrieval; no arbitrary SQL or URLs.

- Acceptance: Prompt injection cannot grant access or execute writes; numerical claims validated against engine outputs.

- Legacy reference: S10; KW-1501–1526, KW-1601–1618

- Prior dependencies: PRD-44, PRD-31

### PRD-46 — AI and proactive intelligence

P2 | R4 | Unreconciled

- Requirement: Optional private tenancy document analysis with clause/page references and jurisdiction.

- Acceptance: No legal guarantee; retention/deletion controls; document content not used for training by default.

- Legacy reference: S10; KW-1501–1526, KW-1601–1618

- Prior dependencies: PRD-45

### PRD-47 — AI and proactive intelligence

P0 | R1B | Unreconciled

- Requirement: Monitor authorised material changes and notify opted-in users.

- Acceptance: Periodic checks not called live; unavailable not removed; deduplication, quiet hours and reauthorisation tested.

- Legacy reference: S10; KW-1501–1526, KW-1601–1618

- Prior dependencies: PRD-30, PRD-02

### PRD-48 — Commercial

P2 | R3 | Unreconciled

- Requirement: Free essentials remain accessible; offer optional nonrenewing Move Pass and reports with transparent terms.

- Acceptance: No forced subscription or hidden renewal; expired pass does not delete personal records.

- Legacy reference: S11; KW-1701–1715, KW-2001–2012

- Prior dependencies: PRD-18

### PRD-49 — Commercial

P2 | R3 | Unreconciled

- Requirement: Hosted checkout, verified webhook, idempotent fulfilment, entitlement and usage ledger.

- Acceptance: Duplicate webhook cannot grant twice; refunds and reconciliation tested; server enforces access.

- Legacy reference: S11; KW-1701–1715, KW-2001–2012

- Prior dependencies: PRD-48

### PRD-50 — Commercial

P2 | R3 | Unreconciled

- Requirement: Private versioned reports and approved partner referrals.

- Acceptance: Explicit share preview; affiliate disclosure; commission never changes suitability ranking.

- Legacy reference: S11; KW-1701–1715, KW-2001–2012

- Prior dependencies: PRD-49, PRD-10

### PRD-51 — Employer and API

P2 | R3 | Unreconciled

- Requirement: Organisation workspaces, roles, workplaces, shifts, programmes and sponsorship.

- Acceptance: Cross-tenant isolation; employee account independent; offboarding preserves personal records.

- Legacy reference: S12; KW-1801–1818, KW-1901–1918

- Prior dependencies: PRD-02

### PRD-52 — Employer and API

P2 | R3 | Unreconciled

- Requirement: Voluntary relocation support and privacy-safe aggregate analytics.

- Acceptance: Employer cannot see private finances, preferences, documents, chats or housing decisions; suppress small cohorts.

- Legacy reference: S12; KW-1801–1818, KW-1901–1918

- Prior dependencies: PRD-51

### PRD-53 — Employer and API

P2 | R4 | Unreconciled

- Requirement: Versioned commercial API with scoped keys, quotas, metering and permitted public projections.

- Acceptance: Revoked key denied; licence checked through derived data; no private or raw community data exposed.

- Legacy reference: S12; KW-1801–1818, KW-1901–1918

- Prior dependencies: PRD-31, PRD-49

### PRD-54 — Employer and API

P2 | R4 | Unreconciled

- Requirement: Synthetic sandbox, OpenAPI documentation and controlled design-partner pilot.

- Acceptance: Separate credentials/data; no production redistribution before rights confirmed.

- Legacy reference: S12; KW-1801–1818, KW-1901–1918

- Prior dependencies: PRD-53

### PRD-55 — Administration and governance

P0 | R0 | Unreconciled

- Requirement: Restricted operational access, audit events, correction workflows, feature flags and privacy requests.

- Acceptance: Least privilege; sensitive actions audited; no raw secrets in logs.

- Legacy reference: S13; KW-2201–2218

- Prior dependencies: PRD-02

### PRD-56 — Administration and governance

P1 | R2 | Unreconciled

- Requirement: Moderation, provider health, job retries, identity review and commercial support dashboards.

- Acceptance: Role separation; reversible actions where possible; no blanket private-data access.

- Legacy reference: S13; KW-2201–2218

- Prior dependencies: PRD-55

### PRD-57 — Production readiness

P0 | R0 | Unreconciled

- Requirement: CI, staging, migrations, monitoring, backups, incident response and rollback.

- Acceptance: Fresh and upgrade migration tests; restore drill; release approval and rollback documented.

- Legacy reference: S14; KW-2401–2424

- Prior dependencies: PRD-01

### PRD-58 — Production readiness

P0 | R0 | Unreconciled

- Requirement: Enforce request limits, resource-level authorisation, secret management, dependency checks and spend caps.

- Acceptance: Abuse tests pass; no critical unresolved defects; provider outage degrades gracefully.

- Legacy reference: S14; KW-2401–2424

- Prior dependencies: PRD-01

### PRD-59 — Growth and outcomes

P0 | R1B | Unreconciled

- Requirement: Privacy-aware typed analytics, guest activation, technical SEO and voluntary feedback.

- Acceptance: Demo/bot/test events excluded; private routes not indexed; sensitive data excluded from analytics.

- Legacy reference: S15; KW-2301–2315

- Prior dependencies: PRD-01

### PRD-60 — Growth and outcomes

P1 | R2 | Unreconciled

- Requirement: Public calculators, eligible area guides, shareable comparisons and journey lifecycle.

- Acceptance: Reuse cost engine; thin or restricted pages not published; sharing revocable.

- Legacy reference: S15; KW-2301–2315

- Prior dependencies: PRD-18, PRD-10

### PRD-61 — Growth and outcomes

P1 | R2 | Unreconciled

- Requirement: Record voluntary housing outcomes and actual cost feedback for eligible research.

- Acceptance: Historical estimate version retained; category errors measured; withdrawal supported.

- Legacy reference: S15; KW-2301–2315

- Prior dependencies: PRD-18, PRD-02

### PRD-62 — Growth and outcomes

P2 | R4 | Unreconciled

- Requirement: Referral, lifecycle messaging, controlled experiments and growth dashboard.

- Acceptance: Consent and opt-out enforced; no false scarcity or fabricated metrics.

- Legacy reference: S15; KW-2301–2315

- Prior dependencies: PRD-59, PRD-49

### PRD-63 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: User-selected housing journey and adaptive dashboard

- Acceptance: Switch modes without deleting records; no inferred status

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-64 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: Follow areas and local feed; Q&A and helpful feedback (extends 23)

- Acceptance: Follow/unfollow changes feed; replies persist; report and block available

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-65 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: Private My Home profile

- Acceptance: Other accounts cannot read address or tenancy details

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-66 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: Manual expenses, recurring items, budgets and monthly history

- Acceptance: Exact minor-unit totals; edits and deletion recalculate; unknown not zero

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-67 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: User-defined tenancy and bill dates

- Acceptance: Timezone-aware reminders; edit/cancel suppresses obsolete notifications

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-68 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: Shared notifications and optional digest

- Acceptance: Deduplicate; respect quiet hours, consent, unsubscribe and access revocation

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-69 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: Saved listing price and availability history (extends 47)

- Acceptance: Supported checks only; failed check distinct from delisting; timestamp visible

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-70 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: Basic household chat, shared lists, ballots and expense proposals (extends 40–43)

- Acceptance: Membership checked on every read/write; no money transfers

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-71 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: Curated local offers and redemption codes

- Acceptance: Real approved offers only; expiry, terms and sponsorship visible

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-72 — Retention and growth

P0 | R1B | Unreconciled

- Requirement: Contributor impact events and dashboard (extends 28)

- Acceptance: Unique eligible views and actual downstream use; no demo/bot/self inflation

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-73 — Retention and growth

P1 | R2 | Unreconciled

- Requirement: Optional contribution of actual expense observations

- Acceptance: Separate explicit permission; redaction and withdrawal; small samples suppressed

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-74 — Retention and growth

P1 | R2 | Unreconciled

- Requirement: Compare recorded actuals with earlier estimates

- Acceptance: Same period, scope and categories; missing values explicit

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-75 — Retention and growth

P1 | R2 | Unreconciled

- Requirement: Non-transferable KribPoints and separate reputation XP

- Acceptance: Idempotent award ledger; pending approval, caps, reversal and redemption audit

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-76 — Retention and growth

P1 | R2 | Unreconciled

- Requirement: Qualified two-sided referral rewards

- Acceptance: No self-referrals; reward only after genuine qualifying activity

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-77 — Retention and growth

P1 | R2 | Unreconciled

- Requirement: Targeted missions and founding ambassadors

- Acceptance: Budget reserved before offer; neutral eligibility; no reward for positive sentiment

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-78 — Retention and growth

P1 | R3 | Unreconciled

- Requirement: Local business pilot and attribution

- Acceptance: Approved offer owner, aggregate redemption counts, no private household data

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-79 — Retention and growth

P1 | R2 | Unreconciled

- Requirement: Retention experiments and incentive-independent usage

- Acceptance: Cohort metrics exclude bots/demos; rewarded and unrewarded behaviour distinguished

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

### PRD-80 — Retention and growth

P2 | R4 | Unreconciled

- Requirement: Advanced Living, partner cashback and forecasting

- Acceptance: Separate consent, commercial approval, calibrated predictions and reconciliation

- Legacy reference: Mapping pending

- Prior dependencies: Mapping pending

## Module task references

- **CE-01** — Read-only community inventory and traceability (R0). Related PRD 23–28, 64, 72; source fields: S1-01; Existing demo/real boundaries documented. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-02** — Persistent post/version schema and RLS (R1B). Related PRD 23–28, 64, 72; source fields: CE-01, auth baseline; Cross-account and draft isolation tests pass. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-03** — Area catalogue and follows (R1B). Related PRD 23–28, 64, 72; source fields: CE-02; Follow persists; stable area identity. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-04** — Feed and composer (R1B). Related PRD 23–28, 64, 72; source fields: CE-02/03; Cursor, reload, empty/error states. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-05** — Comments and Q&A (R1B). Related PRD 23–28, 64, 72; source fields: CE-04; Thread integrity, persistent answers. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-06** — Helpful reactions and blocks (R1B). Related PRD 23–28, 64, 72; source fields: CE-05; Idempotency, blocked interactions. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-07** — Reporting, moderation, appeals (R1B). Related PRD 23–28, 64, 72; source fields: CE-02; Audit and restricted visibility. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-08** — Structured reports and permission (R1B). Related PRD 23–28, 64, 72; source fields: CE-04/07, property contracts; Explicit consent, unknown fields preserved. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-09** — Shared outbox and notification adapter (R1B). Related PRD 23–28, 64, 72; source fields: CE-02, shared infrastructure; Retry/revocation tests. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-10** — Impact events and dashboard (R1B). Related PRD 23–28, 64, 72; source fields: CE-06/08/09; Deduped real metrics, no demo events. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-11** — Public launch safety and accessibility gate (R1B). Related PRD 23–28, 64, 72; source fields: CE-01–10; RLS, abuse, moderation and browser checks. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-12** — Secure media (R2). Related PRD 23–28, 64, 72; source fields: CE-07; Quarantine, access, metadata tests. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-13** — Candidate extraction (R2). Related PRD 23–28, 64, 72; source fields: CE-08/09; Typed output, source spans, abstention. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-14** — Corroboration and evidence projections (R2). Related PRD 23–28, 64, 72; source fields: CE-13; Conflicts and withdrawal propagated. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **CE-15** — Downstream attribution and missions adapter (R2). Related PRD 23–28, 64, 72; source fields: CE-10/14; Actual evidence use; no double rewards. Source: Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md.

- **LE-01** — Read-only reconciliation and estimates (R0). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: S1-01; R0. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-02** — Private home schema, RLS and profile UI (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-01, identity; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-03** — Money/date contracts and expense CRUD (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-02, cost contracts; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-04** — Monthly summaries and budgets (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-03; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-05** — Recurring templates and confirmation (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-03; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-06** — Tenancy dates and moving checklist (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-02; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-07** — Reminder integration and cancellation (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-05/06, shared notifications; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-08** — Shared expense proposals and allocation (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-03, household membership; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-09** — Living dashboard and navigation (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-04/06/07, shared links; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-10** — Export/deletion and access tests (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-02–09; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-11** — Accessibility/regression and release gate (R1B). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-10; R1b. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-12** — Estimate snapshot and actual variance (R2). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-04, cost engine; R2. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-13** — Voluntary cost observations (R2). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-12, community evidence; R2. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LE-14** — Aggregation and research evaluation (R2). Related PRD 16–22, 63, 65–67, 70, 73–74; source fields: LE-13; R2. Source: Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md.

- **LC-01** — Repository reconciliation and traceability (R0). Related PRD 50, 71, 78; source fields: R0; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-02** — Partner pilot register, terms and approval checklist (R1B). Related PRD 50, 71, 78; source fields: R1b; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-03** — Business/offer/version schema and RLS (R1B). Related PRD 50, 71, 78; source fields: R1b; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-04** — Operator curation and publication workflow (R1B). Related PRD 50, 71, 78; source fields: R1b; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-05** — Resident offer browse and detail (R1B). Related PRD 50, 71, 78; source fields: R1b; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-06** — Atomic claim, capacity and redemption (R1B). Related PRD 50, 71, 78; source fields: R1b; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-07** — Scoped merchant verification and complaints (R1B). Related PRD 50, 71, 78; source fields: R1b; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-08** — Outbox, expiry and basic attribution (R1B). Related PRD 50, 71, 78; source fields: R1b; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-09** — Security, privacy and accessibility release gate (R1B). Related PRD 50, 71, 78; source fields: R1b; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-10** — Partner portal and aggregate analytics (R3). Related PRD 50, 71, 78; source fields: R2/R3; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-11** — Billing and sponsored campaigns (R3). Related PRD 50, 71, 78; source fields: R3; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-12** — Affiliate and reward fulfilment integration (R3). Related PRD 50, 71, 78; source fields: R3; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **LC-13** — Commercial experiments and regional expansion (R3). Related PRD 50, 71, 78; source fields: R3; . Source: Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md.

- **RI-01** — Repository reconciliation (R0). Related PRD 47, 67–69, 72, 79; source fields: S1-01; R0. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-02** — Event/outbox/job contracts and schema (R1B). Related PRD 47, 67–69, 72, 79; source fields: identity/RLS; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-03** — Worker leases, retry, replay and budgets (R1B). Related PRD 47, 67–69, 72, 79; source fields: RI-02; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-04** — Preferences and safe inbox (R1B). Related PRD 47, 67–69, 72, 79; source fields: RI-02; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-05** — Reminder schedules and occurrences (R1B). Related PRD 47, 67–69, 72, 79; source fields: RI-03/04, Living; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-06** — Provider approval and watch contracts (R1B). Related PRD 47, 67–69, 72, 79; source fields: property identity; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-07** — Snapshot checks and change detection (R1B). Related PRD 47, 67–69, 72, 79; source fields: RI-03/06; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-08** — Community/area/group event integration (R1B). Related PRD 47, 67–69, 72, 79; source fields: RI-04, community/groups; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-09** — Impact and offer event integration (R1B). Related PRD 47, 67–69, 72, 79; source fields: RI-04, impact/offers; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-10** — Notification centre UX and deep links (R1B). Related PRD 47, 67–69, 72, 79; source fields: RI-04; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-11** — Optional email digest and unsubscribe (Conditional). Related PRD 47, 67–69, 72, 79; source fields: RI-04, legal/provider approval; conditional. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-12** — Retention analytics and experiments (R2). Related PRD 47, 67–69, 72, 79; source fields: eligible events; R2. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RI-13** — Security, concurrency, accessibility and release (R1B). Related PRD 47, 67–69, 72, 79; source fields: all launch tasks; R1b. Source: Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md.

- **RG-01** — Read-only reconciliation and pilot rules (R0). Related PRD 75–77, 79; source fields: S1-01; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-02** — Manual pilot register, budget and terms (R1B). Related PRD 75–77, 79; source fields: RG-01, approval; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-03** — Shared event and qualification contracts (R2). Related PRD 75–77, 79; source fields: outbox, CE-09; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-04** — Points ledger and RLS (R2). Related PRD 75–77, 79; source fields: RG-03; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-05** — Award rules, caps and reversals (R2). Related PRD 75–77, 79; source fields: RG-04; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-06** — Separate XP and recognition (R2). Related PRD 75–77, 79; source fields: RG-03; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-07** — Catalogue and atomic redemption (R2). Related PRD 75–77, 79; source fields: RG-04, entitlements; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-08** — Referral qualification (R2). Related PRD 75–77, 79; source fields: RG-05, auth; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-09** — Mission budget and submissions (R2). Related PRD 75–77, 79; source fields: RG-05, CE-08; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-10** — Rewards UI and impact integration (R2). Related PRD 75–77, 79; source fields: RG-06–09, CE-10; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-11** — Admin review, appeals and fraud controls (R2). Related PRD 75–77, 79; source fields: RG-04–09; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-12** — Experiments and commercial analytics (R2). Related PRD 75–77, 79; source fields: RG-02, analytics; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

- **RG-13** — Security, concurrency and release gate (R2). Related PRD 75–77, 79; source fields: RG-03–12; . Source: Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md.

## Capacity

- Foundation: 45 hours

- Passport / official data: 50 hours

- Cost / compare: 40 hours

- Community / Q&A: 45 hours

- Living: 35 hours

- Monitoring / notifications: 30 hours

- Household / impact: 25 hours

- Offers / commercial pilot: 15 hours

- Navigation / UX: 15 hours

- Research: 65 hours

- Testing / release: 50 hours

- Contingency: 40 hours

Total: 455 hours; planning ceiling, not bottom-up estimate.

## Execution

Start S1-01. Recover exact KW IDs from historical planning and repository; map every requirement and module reference to canonical executable tasks, resolve overlaps and dependency cycles, estimate once per task, and record actual evidence. Do not implement before approval. If R1B exceeds capacity, extend schedule or secure resources rather than silently remove launch capabilities.