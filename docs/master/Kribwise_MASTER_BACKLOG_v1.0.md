# Kribwise master development backlog — KW-D04 v1.0
Draft · Evolvaer · 20 December 2026

## Execution rules
- **Scope:** 62 requirement-level work packages; not a recovered full sprint-task inventory.
- **Sources:** KW-D02 v1.0 §6; KW-D03 v1.0; audit baseline 18 Dec 2026.
- **Legacy IDs:** Workstream references copied from PRD; exact task mappings require reconciliation.
- **First action:** S1-01 read-only repository reconciliation; record commit, tests and task mapping.
- **Priority:** P0–P3 inherited from PRD; release assignments and dependencies proposed.
- **Estimates:** Blank until task sizing; zero total means no estimates entered, not zero workload.
- **Verification:** Verified requires repository evidence, passing tests and applicable review.
- **Cross-cutting:** Security, privacy, accessibility and operations accompany each release.
- **Capacity:** 455 effective hours Jan–Jun assumption; reduce scope after sizing.
- **External blockers:** Confirm licences, provider access, legal review and budget before activation.

### PRD-01 — Engineering and identity
Priority: P0 | Release: R0 | Sprint: 1 | Legacy reference: S1; KW-101–108, KW-301–312
- Requirement: Preserve current routes, imports, library, groups, exports and demos through additive changes.
- Acceptance: Regression fixtures and existing links work after migration.
- Proposed dependencies: None
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-02 — Engineering and identity
Priority: P0 | Release: R0 | Sprint: 1 | Legacy reference: S1; KW-101–108, KW-301–312
- Requirement: Support email authentication, configured OAuth, account recovery and deletion; verify session and resource ownership.
- Acceptance: Anonymous and second-account requests cannot read private data; recovery/deletion tested.
- Proposed dependencies: PRD-01
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-03 — Engineering and identity
Priority: P0 | Release: R0 | Sprint: 1 | Legacy reference: S1; KW-101–108, KW-301–312
- Requirement: Import authorised HTTP(S) listing URLs and permit manual entry when extraction fails. Preserve source URL, retrieval date and editable fields.
- Acceptance: Block unsafe destinations, oversized requests and redirect bypass; blocked/monthly/ambiguous pages offer manual fallback.
- Proposed dependencies: PRD-01
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-04 — Engineering and identity
Priority: P0 | Release: R0 | Sprint: 1 | Legacy reference: S1; KW-101–108, KW-301–312
- Requirement: Distinguish building, dwelling, room, listing and offer; use canonical IDs and source identifiers.
- Acceptance: Two offers may refer to one dwelling; separate flats are not merged by address alone.
- Proposed dependencies: PRD-01
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-05 — Engineering and identity
Priority: P0 | Release: R0 | Sprint: 1 | Legacy reference: S1; KW-101–108, KW-301–312
- Requirement: Suggest ambiguous matches for review; preserve original IDs and reversible merge history.
- Acceptance: Repeated imports are idempotent; uncertain matches do not auto-merge.
- Proposed dependencies: PRD-04
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-06 — Engineering and identity
Priority: P0 | Release: R0 | Sprint: 1 | Legacy reference: S1; KW-101–108, KW-301–312
- Requirement: Record evidence origin, verification, visibility, source date, expiry and licence.
- Acceptance: Unknown, disputed, stale and restricted facts remain distinguishable.
- Proposed dependencies: PRD-04
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-07 — Digital Property Passport
Priority: P0 | Release: R1 | Sprint: 2 | Legacy reference: S2; KW-401–420
- Requirement: Display property/unit/offer identity, authorised images, source links, rent, deposit, contract and availability status.
- Acceptance: User can distinguish property facts from advertised offer and private edits.
- Proposed dependencies: PRD-04, PRD-06
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-08 — Digital Property Passport
Priority: P0 | Release: R1 | Sprint: 2 | Legacy reference: S2; KW-401–420
- Requirement: Show financial, energy, council tax, utility, location and evidence sections; expand with connectivity, environment, community and history.
- Acceptance: Missing sections show unknown/unavailable, never fabricated zero or verified status.
- Proposed dependencies: PRD-07
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-09 — Digital Property Passport
Priority: P0 | Release: R1 | Sprint: 2 | Legacy reference: S2; KW-401–420
- Requirement: Provide evidence drawer, dates, assumptions, correction request and completeness indicator.
- Acceptance: Each material claim links to its eligible source; completeness is not presented as property quality.
- Proposed dependencies: PRD-06, PRD-07
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-10 — Digital Property Passport
Priority: P0 | Release: R1 | Sprint: 2 | Legacy reference: S2; KW-401–420
- Requirement: Save, compare and share eligible passport snapshots.
- Acceptance: Sharing preview excludes private notes, budgets and workplaces by default; revoked links cease serving data.
- Proposed dependencies: PRD-02, PRD-07
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-11 — Official data
Priority: P0 | Release: R1 | Sprint: 3 | Legacy reference: S3; KW-501–508
- Requirement: Retrieve or assist lookup of EPC rating, certificate date and scope from authorised sources.
- Acceptance: Ambiguous unit or unavailable provider does not create a verified match.
- Proposed dependencies: PRD-04, PRD-06
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-12 — Official data
Priority: P0 | Release: R1 | Sprint: 3 | Legacy reference: S3; KW-501–508
- Requirement: Support council tax band, authority, financial year, parish where relevant, charge and contribution scenarios.
- Acceptance: Assisted lookup works if no approved API; discount/exemption not assumed; liability distinct from contribution.
- Proposed dependencies: PRD-04, PRD-06
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-13 — Official data
Priority: P0 | Release: R1 | Sprint: 3 | Legacy reference: S3; KW-501–508
- Requirement: Support dated energy reference rates and standing charges; manual user inputs if unavailable.
- Acceptance: Gas/electricity separately calculated; EPC not treated as actual usage or tariff.
- Proposed dependencies: PRD-06
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-14 — Official data
Priority: P1 | Release: R2 | Sprint: 3 | Legacy reference: S3; KW-501–508
- Requirement: Enrich water, broadband/mobile, geographic and environmental attributes where licensed.
- Acceptance: Premises vs postcode precision, metering, coverage and dates visible.
- Proposed dependencies: PRD-06
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-15 — Official data
Priority: P1 | Release: R2 | Sprint: 3 | Legacy reference: S3; KW-501–508
- Requirement: Background enrichment uses bounded retries, cache, quotas, source-specific refresh and conflict handling.
- Acceptance: Provider failure retains labelled last-known data; older job cannot overwrite newer version.
- Proposed dependencies: PRD-06
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-16 — True Cost Engine
Priority: P0 | Release: R1 | Sprint: 4 | Legacy reference: S4; KW-601–612
- Requirement: Use integer minor currency units and explicit period, scope, basis, status and effective dates.
- Acceptance: Weekly/monthly/annual conversions distinguish annualised estimates from dated contractual payments.
- Proposed dependencies: PRD-06
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-17 — True Cost Engine
Priority: P0 | Release: R1 | Sprint: 4 | Legacy reference: S4; KW-601–612
- Requirement: Itemise rent, council tax, energy, water, broadband and other recurring expenses; support included/capped/unknown/NA.
- Acceptance: Unknown never silently becomes zero; included bills not double counted.
- Proposed dependencies: PRD-16
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-18 — True Cost Engine
Priority: P0 | Release: R1 | Sprint: 4 | Legacy reference: S4; KW-601–612
- Requirement: Compare compatible occupancy, currency and time horizons; show contract coverage gaps.
- Acceptance: £142 × 51 = £7,242; £146 × 44 = £6,424; seven-week gap shown, not an equivalent annual saving.
- Proposed dependencies: PRD-17
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-19 — True Cost Engine
Priority: P0 | Release: R1 | Sprint: 4 | Legacy reference: S4; KW-601–612
- Requirement: Separate recoverable deposit, nonrecoverable one-off charges, prepaid rent and move-in cash.
- Acceptance: Advance rent appears once in expenditure; deposit separate from recurring cost.
- Proposed dependencies: PRD-16
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-20 — True Cost Engine
Priority: P1 | Release: R2 | Sprint: 4 | Legacy reference: S4; KW-601–612
- Requirement: Model low/central/high scenarios, sensitivity, break-even, dated cashflow and affordability.
- Acceptance: Assumptions visible; scenarios not described as statistical confidence intervals without validation.
- Proposed dependencies: PRD-18, PRD-19
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-21 — True Cost Engine
Priority: P1 | Release: R2 | Sprint: 4 | Legacy reference: S4; KW-601–612
- Requirement: Include user-entered commuting costs, frequency and optional time valuation separately.
- Acceptance: Cash cost and time cost are not conflated; missing fares remain unknown.
- Proposed dependencies: PRD-16
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-22 — True Cost Engine
Priority: P1 | Release: R2 | Sprint: 4 | Legacy reference: S4; KW-601–612
- Requirement: Allocate household expenses using exact penny arithmetic and versioned agreements.
- Acceptance: Shares sum exactly to total; uneven shares and remainder policy tested.
- Proposed dependencies: PRD-16
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-23 — Community
Priority: P1 | Release: R2 | Sprint: 5 | Legacy reference: S5; KW-801–810, KW-901–912
- Requirement: Persist posts, replies, reactions and property/area tags with audience controls.
- Acceptance: Reload retains real contributions; seeded demo data never enters real aggregates.
- Proposed dependencies: PRD-02, PRD-04
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-24 — Community
Priority: P1 | Release: R2 | Sprint: 5 | Legacy reference: S5; KW-801–810, KW-901–912
- Requirement: Collect structured viewing, resident and actual-cost observations; distinguish direct debit, estimate and actual expenditure.
- Acceptance: Contributor can correct or withdraw; sensitive attachments private by default.
- Proposed dependencies: PRD-23
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-25 — Community
Priority: P1 | Release: R2 | Sprint: 5 | Legacy reference: S5; KW-801–810, KW-901–912
- Requirement: Provide reporting, moderation, appeals, secure media and publication controls.
- Acceptance: Unapproved content cannot enrich public passport; moderator actions audited.
- Proposed dependencies: PRD-23
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-26 — Community
Priority: P1 | Release: R2 | Sprint: 5 | Legacy reference: S5; KW-801–810, KW-901–912
- Requirement: Extract eligible claims asynchronously with source spans, time, scope and uncertainty; resolve entities conservatively.
- Acceptance: Negation and attribution retained; AI creates candidates, not authoritative facts.
- Proposed dependencies: PRD-24, PRD-25
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-27 — Community
Priority: P1 | Release: R2 | Sprint: 5 | Legacy reference: S5; KW-801–810, KW-901–912
- Requirement: Corroborate, deduplicate, detect contradictions and aggregate comparable observations with sample thresholds.
- Acceptance: Conflicts remain visible; small samples suppressed; withdrawal invalidates affected projections.
- Proposed dependencies: PRD-26
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-28 — Community
Priority: P2 | Release: R4 | Sprint: 5 | Legacy reference: S5; KW-801–810, KW-901–912
- Requirement: Contributor reliability and feedback on contribution impact.
- Acceptance: New users neutral; popularity, payment and protected traits do not determine credibility.
- Proposed dependencies: PRD-27
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-29 — Housing Intelligence Graph
Priority: P1 | Release: R2 | Sprint: 6 | Legacy reference: S6; KW-1001–1010
- Requirement: Connect canonical entities, typed relationships, evidence, validity and recorded time in PostgreSQL.
- Acceptance: Trace a derived claim to authorised source versions; no duplicate authoritative records.
- Proposed dependencies: PRD-04, PRD-06
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-30 — Housing Intelligence Graph
Priority: P1 | Release: R2 | Sprint: 6 | Legacy reference: S6; KW-1001–1010
- Requirement: Track dependencies, invalidation, historical versions and corrections.
- Acceptance: Changed source marks dependent projection stale; older job cannot overwrite current result.
- Proposed dependencies: PRD-29
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-31 — Housing Intelligence Graph
Priority: P1 | Release: R2 | Sprint: 6 | Legacy reference: S6; KW-1001–1010
- Requirement: Provide bounded domain queries and read projections, not arbitrary graph queries.
- Acceptance: Authorisation applies to entity, edge, evidence and cached projection; no indirect private disclosure.
- Proposed dependencies: PRD-29, PRD-30
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-32 — Housing Intelligence Graph
Priority: P2 | Release: R4 | Sprint: 6 | Legacy reference: S6; KW-1001–1010
- Requirement: Support compound structured discovery and validated rule-based insights.
- Acceptance: Missing evidence cannot satisfy a mandatory filter; unsupported claims not generated.
- Proposed dependencies: PRD-31
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-33 — Location
Priority: P1 | Release: R2 | Sprint: 7 | Legacy reference: S7; KW-1101–1114
- Requirement: Support manual and authorised routed journeys, multiple destinations, travel modes and schedules.
- Acceptance: Straight-line distance distinguished from network travel; exact vs approximate precision shown.
- Proposed dependencies: PRD-04
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-34 — Location
Priority: P1 | Release: R2 | Sprint: 7 | Legacy reference: S7; KW-1101–1114
- Requirement: Evaluate outbound and return journeys around shifts, overnight dates, timezones and buffers.
- Acceptance: No service, unknown and provider outage distinct; DST and overnight fixtures pass.
- Proposed dependencies: PRD-33
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-35 — Location
Priority: P1 | Release: R2 | Sprint: 7 | Legacy reference: S7; KW-1101–1114
- Requirement: Estimate fares using explicit frequency and verified eligibility; allow manual overrides.
- Acceptance: Railcard/pass restrictions and unknown fare handled; no guarantee of live price.
- Proposed dependencies: PRD-33, PRD-16
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-36 — Location
Priority: P2 | Release: R4 | Sprint: 7 | Legacy reference: S7; KW-1101–1114
- Requirement: Provide amenities, environmental and area comparisons with evidence.
- Acceptance: Proximity not eligibility; no safety guarantees or demographic steering.
- Proposed dependencies: PRD-33
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-37 — Individual decisions
Priority: P1 | Release: R2 | Sprint: 8 | Legacy reference: S8; KW-1201–1212, KW-1301–1314
- Requirement: Capture explicit requirements, budget, preferences, weights and destinations; allow reset.
- Acceptance: Mandatory constraints evaluated as satisfied, violated, unknown or NA.
- Proposed dependencies: PRD-02
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-38 — Individual decisions
Priority: P1 | Release: R2 | Sprint: 8 | Legacy reference: S8; KW-1201–1212, KW-1301–1314
- Requirement: Score comparable options with transparent methodology; separate suitability from evidence coverage.
- Acceptance: Unknown mandatory constraint not treated as satisfied; show reasons and trade-offs.
- Proposed dependencies: PRD-37, PRD-18
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-39 — Individual decisions
Priority: P2 | Release: R4 | Sprint: 8 | Legacy reference: S8; KW-1201–1212, KW-1301–1314
- Requirement: Support Pareto alternatives, scenarios and versioned preference adaptation.
- Acceptance: User confirms suggested changes; no inference from protected characteristics or private unrelated data.
- Proposed dependencies: PRD-38
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-40 — Households
Priority: P1 | Release: R2 | Sprint: 9 | Legacy reference: S9; KW-1401–1416
- Requirement: Preserve private groups/invites and add persistent shortlists, roles and shared requirements.
- Acceptance: Removed member loses future access; private profile remains private even from owner.
- Proposed dependencies: PRD-02
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-41 — Households
Priority: P1 | Release: R2 | Sprint: 9 | Legacy reference: S9; KW-1401–1416
- Requirement: Support equal/custom expense proposals, combined affordability and explicit member agreement.
- Acceptance: Unknown budget not unlimited; proposal changes invalidate approvals; no contractual liability claim.
- Proposed dependencies: PRD-40, PRD-22
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-42 — Households
Priority: P1 | Release: R2 | Sprint: 9 | Legacy reference: S9; KW-1401–1416
- Requirement: Persist ballots, votes and explicit decision records separately from suitability.
- Acceptance: Ballot version and eligible voters fixed; abstention distinct; no automatic final decision.
- Proposed dependencies: PRD-40
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-43 — Households
Priority: P2 | Release: R4 | Sprint: 9 | Legacy reference: S9; KW-1401–1416
- Requirement: Add private discussions, viewings, checklists, fairness-aware optimisation and conflict resolution.
- Acceptance: Private budgets/workplaces not inferred from small-group outputs; no automatic relaxation of requirements.
- Proposed dependencies: PRD-41, PRD-42
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-44 — AI and proactive intelligence
Priority: P0 | Release: R1 | Sprint: 10 | Legacy reference: S10; KW-1501–1526, KW-1601–1618
- Requirement: Explain facts, costs, uncertainty and next steps using deterministic templates first.
- Acceptance: Works without AI key; exact amounts and periods preserved; evidence references visible.
- Proposed dependencies: PRD-09, PRD-18
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-45 — AI and proactive intelligence
Priority: P2 | Release: R4 | Sprint: 10 | Legacy reference: S10; KW-1501–1526, KW-1601–1618
- Requirement: Contextual assistant uses authorised typed tools and retrieval; no arbitrary SQL or URLs.
- Acceptance: Prompt injection cannot grant access or execute writes; numerical claims validated against engine outputs.
- Proposed dependencies: PRD-44, PRD-31
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-46 — AI and proactive intelligence
Priority: P2 | Release: R4 | Sprint: 10 | Legacy reference: S10; KW-1501–1526, KW-1601–1618
- Requirement: Optional private tenancy document analysis with clause/page references and jurisdiction.
- Acceptance: No legal guarantee; retention/deletion controls; document content not used for training by default.
- Proposed dependencies: PRD-45
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-47 — AI and proactive intelligence
Priority: P2 | Release: R4 | Sprint: 10 | Legacy reference: S10; KW-1501–1526, KW-1601–1618
- Requirement: Monitor authorised material changes and notify opted-in users.
- Acceptance: Periodic checks not called live; unavailable not removed; deduplication, quiet hours and reauthorisation tested.
- Proposed dependencies: PRD-30, PRD-02
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-48 — Commercial
Priority: P2 | Release: R3 | Sprint: 11 | Legacy reference: S11; KW-1701–1715, KW-2001–2012
- Requirement: Free essentials remain accessible; offer optional nonrenewing Move Pass and reports with transparent terms.
- Acceptance: No forced subscription or hidden renewal; expired pass does not delete personal records.
- Proposed dependencies: PRD-18
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-49 — Commercial
Priority: P2 | Release: R3 | Sprint: 11 | Legacy reference: S11; KW-1701–1715, KW-2001–2012
- Requirement: Hosted checkout, verified webhook, idempotent fulfilment, entitlement and usage ledger.
- Acceptance: Duplicate webhook cannot grant twice; refunds and reconciliation tested; server enforces access.
- Proposed dependencies: PRD-48
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-50 — Commercial
Priority: P2 | Release: R3 | Sprint: 11 | Legacy reference: S11; KW-1701–1715, KW-2001–2012
- Requirement: Private versioned reports and approved partner referrals.
- Acceptance: Explicit share preview; affiliate disclosure; commission never changes suitability ranking.
- Proposed dependencies: PRD-49, PRD-10
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-51 — Employer and API
Priority: P2 | Release: R3 | Sprint: 12 | Legacy reference: S12; KW-1801–1818, KW-1901–1918
- Requirement: Organisation workspaces, roles, workplaces, shifts, programmes and sponsorship.
- Acceptance: Cross-tenant isolation; employee account independent; offboarding preserves personal records.
- Proposed dependencies: PRD-02
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-52 — Employer and API
Priority: P2 | Release: R3 | Sprint: 12 | Legacy reference: S12; KW-1801–1818, KW-1901–1918
- Requirement: Voluntary relocation support and privacy-safe aggregate analytics.
- Acceptance: Employer cannot see private finances, preferences, documents, chats or housing decisions; suppress small cohorts.
- Proposed dependencies: PRD-51
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-53 — Employer and API
Priority: P2 | Release: R4 | Sprint: 12 | Legacy reference: S12; KW-1801–1818, KW-1901–1918
- Requirement: Versioned commercial API with scoped keys, quotas, metering and permitted public projections.
- Acceptance: Revoked key denied; licence checked through derived data; no private or raw community data exposed.
- Proposed dependencies: PRD-31, PRD-49
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-54 — Employer and API
Priority: P2 | Release: R4 | Sprint: 12 | Legacy reference: S12; KW-1801–1818, KW-1901–1918
- Requirement: Synthetic sandbox, OpenAPI documentation and controlled design-partner pilot.
- Acceptance: Separate credentials/data; no production redistribution before rights confirmed.
- Proposed dependencies: PRD-53
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-55 — Administration and governance
Priority: P0 | Release: R0 | Sprint: 13 | Legacy reference: S13; KW-2201–2218
- Requirement: Restricted operational access, audit events, correction workflows, feature flags and privacy requests.
- Acceptance: Least privilege; sensitive actions audited; no raw secrets in logs.
- Proposed dependencies: PRD-02
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-56 — Administration and governance
Priority: P1 | Release: R2 | Sprint: 13 | Legacy reference: S13; KW-2201–2218
- Requirement: Moderation, provider health, job retries, identity review and commercial support dashboards.
- Acceptance: Role separation; reversible actions where possible; no blanket private-data access.
- Proposed dependencies: PRD-55
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-57 — Production readiness
Priority: P0 | Release: R0 | Sprint: 14 | Legacy reference: S14; KW-2401–2424
- Requirement: CI, staging, migrations, monitoring, backups, incident response and rollback.
- Acceptance: Fresh and upgrade migration tests; restore drill; release approval and rollback documented.
- Proposed dependencies: PRD-01
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-58 — Production readiness
Priority: P0 | Release: R0 | Sprint: 14 | Legacy reference: S14; KW-2401–2424
- Requirement: Enforce request limits, resource-level authorisation, secret management, dependency checks and spend caps.
- Acceptance: Abuse tests pass; no critical unresolved defects; provider outage degrades gracefully.
- Proposed dependencies: PRD-01
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-59 — Growth and outcomes
Priority: P0 | Release: R1 | Sprint: 15 | Legacy reference: S15; KW-2301–2315
- Requirement: Privacy-aware typed analytics, guest activation, technical SEO and voluntary feedback.
- Acceptance: Demo/bot/test events excluded; private routes not indexed; sensitive data excluded from analytics.
- Proposed dependencies: PRD-01
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-60 — Growth and outcomes
Priority: P1 | Release: R2 | Sprint: 15 | Legacy reference: S15; KW-2301–2315
- Requirement: Public calculators, eligible area guides, shareable comparisons and journey lifecycle.
- Acceptance: Reuse cost engine; thin or restricted pages not published; sharing revocable.
- Proposed dependencies: PRD-18, PRD-10
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-61 — Growth and outcomes
Priority: P1 | Release: R2 | Sprint: 15 | Legacy reference: S15; KW-2301–2315
- Requirement: Record voluntary housing outcomes and actual cost feedback for eligible research.
- Acceptance: Historical estimate version retained; category errors measured; withdrawal supported.
- Proposed dependencies: PRD-18, PRD-02
- Status: Unreconciled; effort TBD; evidence pending.

### PRD-62 — Growth and outcomes
Priority: P2 | Release: R4 | Sprint: 15 | Legacy reference: S15; KW-2301–2315
- Requirement: Referral, lifecycle messaging, controlled experiments and growth dashboard.
- Acceptance: Consent and opt-out enforced; no false scarcity or fabricated metrics.
- Proposed dependencies: PRD-59, PRD-49
- Status: Unreconciled; effort TBD; evidence pending.
