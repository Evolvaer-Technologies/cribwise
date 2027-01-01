# Phase 10 · Controlled beta on hold

[Validation matrix, measured results, defects and next gate](../audits/phase10-validation.md). Local regression and disposable database tests cover publication and second-account discovery with simulated media completion. Migration 121 is a local proposal. Storage, asynchronous delivery, full staging journeys and device validation remain open. No release was launched.

# Phase 03 · Pulse Studio

[Implementation report, file map, media limitations and verification](../specifications/pulse-studio.md). Landlords and agents can simulate publishing from example listings at `/pulse-studio` in development. Real claim shortcuts are read-only. Draft metadata stays in this tab. No public delivery, live targeting, production uploads, new AI inference or property writes. Production approval remains on hold. [Phase 04 proposal](../planning/NEXT_TASK.md) covers a separate renter preview.

# Phase 02 · Housing intentions

[Frontend report, changed files, evidence and backend requirements](../specifications/housing-intentions.md). Signed-in renter development preview at `/intentions`. Six-step planning, account-scoped tab storage, group owner proposals and explicit Discover filter handoff are available locally. Example opportunities and alert choices are illustrative. No live matching, publication, persistent intention service or native editor. Existing profiles and notifications are unchanged. Production approval remains on hold.

# Professional portfolio · Checkpoint 3

Reviewed main at `a0f10e4`. The [professional homepage portfolio](../specifications/professional-experience.md#checkpoint-3--read-only-portfolio) is complete for local read-only use. [SO-6 frontend validation](../planning/signup-onboarding.md#so-6--professional-frontend-completion-report) passed locally with 865 web tests, 19 targeted Chromium cases and the synthetic account-switching smoke. The evidence below records the earlier portfolio checkpoint. [Pulse readiness](../specifications/pulse-readiness.md) documents the repository audit, permission gaps and proposed implementation sequence. The professional preview is recorded above. Production approval remains on hold.

### Files changed

- Under apps/web/app/account, claim-summary.ts validates and projects the profile response, claim-panel.tsx and experience.tsx carry account-scoped records, professional-home.tsx mounts portfolio.tsx and professional-home.css reuses dashboard states and semantic tokens.
- Under apps/web, app/profile/verification-listings.ts reuses published catalogue validation, app/layout.tsx passes the Homes flag, and app/houses/[homeId]/page.tsx and lib/server/listings.ts support exact published details.
- Under apps/web/tests, components/portfolio.test.tsx, integration/catalogue-origin.test.ts and groups-smoke.mjs exercise the new behaviour.
- Documentation includes this status, specifications/professional-experience.md and specifications/pulse-readiness.md. No dependencies or migrations changed. The previous PDF describes the earlier snapshot.

### Local verification

- `npm run typecheck` passed. `npm test` passed 854 tests in 116 files. Node emitted experimental localStorage warnings.
- From apps/web, `node tests/groups-smoke.mjs` passed with an isolated Next production build and intercepted synthetic Chromium sessions. Covered landlord duplicate names, agent empty and post-request states, missing records, search, filtering, unknown role, renter fallback and Groups. Checked layouts at 320, 390 and 1280 pixels and scoped axe checks at 320 dark and 1280 light. The fixture logged server catalogue 503s without a live backend. Card lookup used intercepted browser responses and Passport navigation was checked by link target.
- Component tests cover all four claim states, failure, retry, loading and disabled Passport fallback. Integration tests check exact-ID query constraints. Role fixtures change between navigations. No live account switching, hosted RLS, provider data, production deployment or full cross-browser run was verified.

Hosted session changes and revocation remain staging checks. Before opening writes, validate migrations 002 and 105–106 in isolation and close the first-claim concurrency gap. Managed changes, private enquiries and Pulse publishing remain blocked.

---

# Implementation status · S1-01

Snapshot 8bfefde plus local planning inputs. See [audit and command results](../audits/reconciliation.md), [traceability](TASK_TRACEABILITY.md) and [release gates](DEPENDENCY_MATRIX.md). Status covers the named scope, never production certification.

- Verified requires direct acceptance evidence. Only the five read-only module reports meet this narrow local deliverable test.
- In progress means partial implementation evidenced in source, with acceptance still open. It makes no staffing claim.
- Blocked identifies an unmet prerequisite. Ready means defined and eligible for scheduling after approval. Deferred covers later investment including existing partial code. Unreconciled marks insufficient basis.
- Evidence is static unless explicitly recorded in the audit. Numbers identify infra/migrations, paths starting / identify routes, tests are under apps/web/tests. An arrow separates observed evidence from the outstanding gate. Module notes derive from the matching workstream report linked in traceability. D04 retains full acceptance wording.

## Product requirements

| ID | Priority and phase | Status | Requirement | Evidence and remaining check |
|---|---|---|---|---|
| PRD-01 | P0 R0 | In progress | Preserve current routes, imports, library, groups, exports and demos through additive changes. | 003, /compare, workflows.test.tsx → replay legacy exports, links and demo separation on upgrade |
| PRD-02 | P0 R0 | Blocked | Support email authentication, configured OAuth, account recovery and deletion, verify session and resource ownership. | 030–032, /auth/return, account-form.test.tsx → disposable Supabase session, OAuth, deletion and storage isolation proof outstanding |
| PRD-03 | P0 R0 | In progress | Import authorised HTTP(S) listing URLs and permit manual entry when extraction fails. Preserve source URL, retrieval date and editable fields. | /api/extract, safe-listing-fetch.ts, listing-network.test.ts → mocked import safeguards exercised, confirm rights and manual fallback |
| PRD-04 | P0 R0 | In progress | Distinguish building, dwelling, room, listing and offer, use canonical IDs and source identifiers. | 005, property-core/normalise.ts → existing entities, check legacy unit and offer bindings |
| PRD-05 | P0 R0 | In progress | Suggest ambiguous matches for review, preserve original IDs and reversible merge history. | 006, 084, property-identity.test.ts → rehearse competing decisions and reversal |
| PRD-06 | P0 R0 | In progress | Record evidence origin, verification, visibility, source date, expiry and licence. | 005, 085, property-core/timeline.ts → trace licence and conflict history across corrections |
| PRD-07 | P0 R1A | In progress | Display property/unit/offer identity, authorised images, source links, rent, deposit, contract and availability status. | 007, /houses/[homeId], homes-passport.test.tsx → check authorised image and unavailable states |
| PRD-08 | P0 R1A | Blocked | Show financial, energy, council tax, utility, location and evidence sections, expand with connectivity, environment, community and history. | 007, 010, energy.test.tsx → blocked by unapproved live data for populated sections |
| PRD-09 | P0 R1A | In progress | Provide evidence drawer, dates, assumptions, correction request and completeness indicator. | /api/properties/[propertyId]/corrections, 085 → check private dispute and expiry round trip |
| PRD-10 | P0 R1A | In progress | Save, compare and share eligible passport snapshots. | 003, /c/[publicId], legacy-sharing.test.tsx → prove eligible snapshot redaction and revocation |
| PRD-11 | P0 R1A | Blocked | Retrieve or assist lookup of EPC rating, certificate date and scope from authorised sources. | intelligence/energy, epc.test.ts → KW-502 disabled pending provider review |
| PRD-12 | P0 R1A | Blocked | Support council tax band, authority, financial year, parish where relevant, charge and contribution scenarios. | intelligence/council-tax, council-tax.test.ts → authority and band rights outstanding |
| PRD-13 | P0 R1A | Blocked | Support dated energy reference rates and standing charges, manual user inputs if unavailable. | 009, energy.test.tsx → approved dated tariff source outstanding |
| PRD-14 | P1 R2 | Deferred | Enrich water, broadband/mobile, geographic and environmental attributes where licensed. | 010, 026, water.test.tsx → R2 supplier coverage and licences |
| PRD-15 | P1 R2 | Deferred | Background enrichment uses bounded retries, cache, quotas, source-specific refresh and conflict handling. | 008, 098 → R2 enrichment expansion, reuse queue controls now |
| PRD-16 | P0 R1A | In progress | Use integer minor currency units and explicit period, scope, basis, status and effective dates. | /api/true-cost, finance.test.tsx → verify integer periods, currency and unknowns across callers |
| PRD-17 | P0 R1A | In progress | Itemise rent, council tax, energy, water, broadband and other recurring expenses, support included/capped/unknown/NA. | 009–010, property-expenses.test.tsx → check partial allowances and missing bills |
| PRD-18 | P0 R1A | In progress | Compare compatible occupancy, currency and time horizons, show contract coverage gaps. | /compare, financial-planner.test.tsx → exercise incompatible terms and occupancy |
| PRD-19 | P0 R1A | In progress | Separate recoverable deposit, nonrecoverable one-off charges, prepaid rent and move-in cash. | /budget, finance.test.tsx → reconcile move-in cash and deposits separately |
| PRD-20 | P1 R2 | Deferred | Model low/central/high scenarios, sensitivity, break-even, dated cashflow and affordability. | /api/true-cost/scenarios → R2 uncertainty and sensitivity validation |
| PRD-21 | P1 R2 | Deferred | Include user-entered commuting costs, frequency and optional time valuation separately. | commute.test.tsx, 027 → R2 frequency and fare checks |
| PRD-22 | P1 R2 | Deferred | Allocate household expenses using exact penny arithmetic and versioned agreements. | contributions.test.tsx, 072 → R2 allocation depth, use exact split subset for 70 |
| PRD-23 | P0 R1B | In progress | Persist posts, replies, reactions and property/area tags with audience controls. | 012–014, PersistentFeed → verify reload and private topic boundaries |
| PRD-24 | P0 R1B | In progress | Collect structured viewing, resident and actual-cost observations, distinguish direct debit, estimate and actual expenditure. | 014–016, community.test.tsx → prove per-version consent before publication |
| PRD-25 | P0 R1B | Blocked | Provide reporting, moderation, appeals, secure media and publication controls. | 016, 087 → moderator coverage, appeals and secure media validation outstanding |
| PRD-26 | P1 R2 | Deferred | Extract eligible claims asynchronously with source spans, time, scope and uncertainty, resolve entities conservatively. | 019–021, 098 → R2 extraction safety and withdrawal replay |
| PRD-27 | P1 R2 | Deferred | Corroborate, deduplicate, detect contradictions and aggregate comparable observations with sample thresholds. | 022–024 → R2 independent corroboration and contradiction evaluation |
| PRD-28 | P0 R1B | Blocked | Contributor reliability and feedback on contribution impact. | 017–018 → helpful counts exist, genuine reach and withdrawal reconciliation missing |
| PRD-29 | P1 R2 | Deferred | Connect canonical entities, typed relationships, evidence, validity and recorded time in PostgreSQL. | 025 → R2 graph permission and traversal limits |
| PRD-30 | P1 R2 | Deferred | Track dependencies, invalidation, historical versions and corrections. | 023, 025, 041 → R2 invalidation completeness |
| PRD-31 | P1 R2 | Deferred | Provide bounded domain queries and read projections, not arbitrary graph queries. | 025, 024 → R2 projection access and cost bounds |
| PRD-32 | P2 R4 | Deferred | Support compound structured discovery and validated rule-based insights. | 025, discovery-search.test.tsx → R4 compound search quality |
| PRD-33 | P1 R2 | Deferred | Support manual and authorised routed journeys, multiple destinations, travel modes and schedules. | 026–027, transport-adapter.test.ts → R2 route authorisation and coverage |
| PRD-34 | P1 R2 | Deferred | Evaluate outbound and return journeys around shifts, overnight dates, timezones and buffers. | 052, 102 → R2 shift and jurisdiction validation |
| PRD-35 | P1 R2 | Deferred | Estimate fares using explicit frequency and verified eligibility, allow manual overrides. | 027, commute.test.tsx → R2 verified fare rights |
| PRD-36 | P2 R4 | Deferred | Provide amenities, environmental and area comparisons with evidence. | 028, /areas/[slug] → R4 area comparison evidence |
| PRD-37 | P1 R2 | Deferred | Capture explicit requirements, budget, preferences, weights and destinations, allow reset. | 033–034, personalise.test.tsx → R2 adaptive preference controls |
| PRD-38 | P1 R2 | Deferred | Score comparable options with transparent methodology, separate suitability from evidence coverage. | 035, property-core/scoring.ts → R2 transparent scoring validation |
| PRD-39 | P2 R4 | Deferred | Support Pareto alternatives, scenarios and versioned preference adaptation. | 034–035, property-core/decisions.ts → R4 alternative stability |
| PRD-40 | P0 R1B | In progress | Preserve private groups/invites and add persistent shortlists, roles and shared requirements. | 001, 004, 029, 036 → verify invite removal and shared list isolation |
| PRD-41 | P1 R2 | Deferred | Support equal/custom expense proposals, combined affordability and explicit member agreement. | 035, 072 → R2 combined affordability, pull basic proposal into 70 |
| PRD-42 | P0 R1B | In progress | Persist ballots, votes and explicit decision records separately from suitability. | 036, 038 → check ballot revisions and revoked voters |
| PRD-43 | P0 R1B | In progress | Add private discussions, viewings, checklists, fairness-aware optimisation and conflict resolution. | 036, 038–039 → prove discussion, checklist and fairness boundaries |
| PRD-44 | P0 R1A | In progress | Explain facts, costs, uncertainty and next steps using deterministic templates first. | /api/explanations, explanation-panel.test.tsx → verify fallback with incomplete evidence |
| PRD-45 | P2 R4 | Deferred | Contextual assistant uses authorised typed tools and retrieval, no arbitrary SQL or URLs. | 037, 040, /api/assistant → R4 tool expansion, preserve current limits |
| PRD-46 | P2 R4 | Deferred | Optional private tenancy document analysis with clause/page references and jurisdiction. | /api/tenancy-documents, 073 → R4 provider and document retention review |
| PRD-47 | P0 R1B | Blocked | Monitor authorised material changes and notify opted-in users. | 041–043 → reactive changes only, recurring source and scheduler unapproved |
| PRD-48 | P2 R3 | Deferred | Free essentials remain accessible, offer optional nonrenewing Move Pass and reports with transparent terms. | 044, /pricing → R3 premium terms and entitlement review |
| PRD-49 | P2 R3 | Deferred | Hosted checkout, verified webhook, idempotent fulfilment, entitlement and usage ledger. | 044, /api/commerce/webhook → R3 live provider reconciliation |
| PRD-50 | P2 R3 | Deferred | Private versioned reports and approved partner referrals. | 067–070, /c/[publicId] → R3 referral and report rights |
| PRD-51 | P2 R3 | Deferred | Organisation workspaces, roles, workplaces, shifts, programmes and sponsorship. | 045–052, /relocation → R3 tenant and shift proof |
| PRD-52 | P2 R3 | Deferred | Voluntary relocation support and privacy-safe aggregate analytics. | 053–059 → R3 small-cell disclosure and voluntary milestone review |
| PRD-53 | P2 R4 | Deferred | Versioned commercial API with scoped keys, quotas, metering and permitted public projections. | 060–064, /api/v1 → R4 source distribution and quota verification |
| PRD-54 | P2 R4 | Deferred | Synthetic sandbox, OpenAPI documentation and controlled design-partner pilot. | 065–066, /developers → R4 isolated credential pilot |
| PRD-55 | P0 R0 | Blocked | Restricted operational access, audit events, correction workflows, feature flags and privacy requests. | 081–093, administration.test.tsx → effective grants and privileged recovery evidence pending |
| PRD-56 | P1 R2 | Deferred | Moderation, provider health, job retries, identity review and commercial support dashboards. | 083–089 → R2 broader operations, bring moderation and retry controls forward |
| PRD-57 | P0 R0 | Blocked | CI, staging, migrations, monitoring, backups, incident response and rollback. | .github/workflows/database.yml, stage-release.yml → current disposable restore and staging evidence missing |
| PRD-58 | P0 R0 | In progress | Enforce request limits, resource-level authorisation, secret management, dependency checks and spend caps. | 098, ai-controls.test.ts, demo-isolation.test.tsx → local checks pass, deployed role boundaries unknown |
| PRD-59 | P0 R1B | In progress | Privacy-aware typed analytics, guest activation, technical SEO and voluntary feedback. | 094–096, growth.test.tsx → check consent, guest exclusions and dedupe |
| PRD-60 | P1 R2 | Deferred | Public calculators, eligible area guides, shareable comparisons and journey lifecycle. | 097, /tools/rent → R2 indexing and eligibility review |
| PRD-61 | P1 R2 | Deferred | Record voluntary housing outcomes and actual cost feedback for eligible research. | 079, 094 → R2 purpose-specific opt-in and withdrawal |
| PRD-62 | P2 R4 | Deferred | Referral, lifecycle messaging, controlled experiments and growth dashboard. | 095–096 → R4 broad experiments, retain consent checks now |
| PRD-63 | P0 R1B | In progress | User-selected housing journey and adaptive dashboard | 033, account-session.tsx → explicit journey switch and persistence unconfirmed |
| PRD-64 | P0 R1B | In progress | Follow areas and local feed, Q&A and helpful feedback (extends 23) | 013, 018, community-spaces.test.tsx → follow path exists, prove block and reply delivery |
| PRD-65 | P0 R1B | In progress | Private My Home profile | 071, /my-home → test owner-only profile and departure |
| PRD-66 | P0 R1B | In progress | Manual expenses, recurring items, budgets and monthly history | 072, /budget → monthly private budgets and planned-only confirmation missing |
| PRD-67 | P0 R1B | Blocked | User-defined tenancy and bill dates | 074 → query-time dates, durable occurrence and cancellation missing |
| PRD-68 | P0 R1B | In progress | Shared notifications and optional digest | 018, 043, 074 → reconcile independent inbox sources and quiet hours |
| PRD-69 | P0 R1B | Blocked | Saved listing price and availability history (extends 47) | 041 → no approved periodic refresh, need comparable timestamped history |
| PRD-70 | P0 R1B | In progress | Basic household chat, shared lists, ballots and expense proposals (extends 40–43) | 036, 072 → check shared proposals without private expense disclosure |
| PRD-71 | P0 R1B | Blocked | Curated local offers and redemption codes | 067–070 → affiliate catalogue lacks authenticated stock-backed redemption and pilot agreement |
| PRD-72 | P0 R1B | Blocked | Contributor impact events and dashboard (extends 28) | 018 → no proven unique audience or actual downstream-use attribution |
| PRD-73 | P1 R2 | Deferred | Optional contribution of actual expense observations | 079 → R2 separately governed opt-in observations |
| PRD-74 | P1 R2 | Deferred | Compare recorded actuals with earlier estimates | 078 → R2 aligned historical cost comparisons |
| PRD-75 | P1 R2 | Deferred | Non-transferable KribPoints and separate reputation XP | 044 promotion grants only → R2 funded ledger and XP absent |
| PRD-76 | P1 R2 | Deferred | Qualified two-sided referral rewards | 095 channel only → R2 pair and fraud review required |
| PRD-77 | P1 R2 | Deferred | Targeted missions and founding ambassadors | 018 lacks mission funding → R2 neutral briefs and reservations |
| PRD-78 | P1 R3 | Deferred | Local business pilot and attribution | 068–070 referral ledger → R3 scoped merchant aggregates |
| PRD-79 | P1 R2 | Deferred | Retention experiments and incentive-independent usage | 096 cohort metrics → R2 unpaid activity and incentive separation |
| PRD-80 | P2 R4 | Deferred | Advanced Living, partner cashback and forecasting | 078 and 069 → R4 forecasting validation and cashback approval |

## Specification tasks

| ID | Phase | Status | Evidence and gate |
|---|---|---|---|
| CE-01 | R0 | Verified | Read-only inventory and mapping present in CE report. External approvals remain open. |
| CE-02 | R1B | In progress | 012 entries/history and 016 permissions. Prove immutable revision, approved-only publication, draft and cross-account RLS. |
| CE-03 | R1B | In progress | 013 and SpaceDirectory. Verify Chester, hierarchy, follows, mute and unfollow. |
| CE-04 | R1B | In progress | PersistentFeed and composer. Verify stable cursors, links, accessibility and all error states. |
| CE-05 | R1B | In progress | Timeline and parent checks. Prove same-thread replies, question filtering and duplicate-submit behaviour. |
| CE-06 | R1B | In progress | 018 reaction operations. Missing personal block path. Prove recipient eligibility and concurrency safety. |
| CE-07 | R1B | Blocked | 016, 087 and Decisions. Test confidentiality, restrictions, escalation and appeals. |
| CE-08 | R1B | In progress | 014–016. Confirm typed reports, private links, per-version consent and visible withdrawal receipts. |
| CE-09 | R1B | In progress | 018, 041–043, 074. Integrate one inbox with authorised reads, replay and withdrawal. |
| CE-10 | R1B | Blocked | 018 contribution_impact only. Reconcile counts, add eligible reach and private as-of display. No public credibility inference. |
| CE-11 | R1B | Blocked | 016, 087 and community.test.tsx lack a full moderation rehearsal. Reserve 12 verification hours. |
| CE-12 | R2 | Deferred | PRD-25 safety applies now to exposed media. 012 photos, 016 metadata and local image preparation. Require quarantine and authorised delivery before media launch. |
| CE-13 | R2 | Deferred | 019–021 and 098. Prove permission and audience checks at dispatch and settlement, typed spans and abstention. |
| CE-14 | R2 | Deferred | 022–024. Prove suppression, contradiction handling, expiration and downstream invalidation. |
| CE-15 | R2 | Deferred | R1b requires actual use under PRD-72. Defer missions only. Passport and comparison evidence interfaces exist. Actual consumption events and qualifying missions remain unproven. |
| LE-01 | R0 | Verified | Read-only inventory and mapping present in LE report. External approvals remain open. |
| LE-02 | R1B | In progress | 071, /my-home · Partial. Extend home access and optional profile fields. Confirm account isolation before inviting. |
| LE-03 | R1B | In progress | 072, 075 · Partial. Private dated expense CRUD, exact inputs, idempotency, versions and correction. |
| LE-04 | R1B | In progress | 072 · /budget lacks a confirmed private monthly record. Separate recorded history, categories, coverage and variance. |
| LE-05 | R1B | In progress | 072 · Partial. Reuse anchor logic. Add planned, skipped and confirmed occurrence lifecycle. |
| LE-06 | R1B | In progress | 074, 077 · Partial. Reuse date editor and move tasks. Check optional dates, order, completion and archive. |
| LE-07 | R1B | Blocked | 074 · Partial. Versioned schedules, timezone, cancellation and authorised dispatch. |
| LE-08 | R1B | In progress | 072, 036 · Partial. Shared proposal preview, exact split, dispute, revocation and stale responses. |
| LE-09 | R1B | In progress | /my-home, 071 · Partial. Selected mode, private monthly dashboard, explicit area and approved links. |
| LE-10 | R1B | In progress | 076, 080 · Partial. Extend role-sensitive exports, lifecycle, retention, ID isolation and access regression. |
| LE-11 | R1B | Blocked | my-home.test.tsx, 071–080 · Open gate. Module fixes and independent release checks. |
| LE-12 | R2 | Deferred | 078 · R2 partial. Immutable comparable snapshot and matched-category variance. |
| LE-13 | R2 | Deferred | 079 · R2 partial. Separate redacted contribution preview, versioned permission and withdrawal. |
| LE-14 | R2 | Deferred | 079 · R2 partial. Household suppression, recomputation and governed temporal evaluation. |
| LC-01 | R0 | Verified | Read-only inventory and mapping present in LC report. External approvals remain open. |
| LC-02 | R1B | Ready | 067–070 referrals only. LC-01 → pilot register, terms and approval checklist support |
| LC-03 | R1B | Blocked | 067–070 referrals only. LC-02 and identity/RLS → business extensions, versions, policies and generated contracts |
| LC-04 | R1B | Blocked | 067–070 referrals only. LC-03 → restricted curation, approval, pause and audit |
| LC-05 | R1B | Blocked | 067–070 referrals only. LC-03/04 → area browse, terms, claim status and history |
| LC-06 | R1B | Blocked | 067–070 referrals only. LC-03 → capacity, issuance, rotation and single confirmation |
| LC-07 | R1B | Blocked | 067–070 referrals only. LC-06 → verifier scope, revocation and complaint handling |
| LC-08 | R1B | Blocked | 067–070 referrals only. LC-06 and RI-02/03 → events, expiry and reconciliation |
| LC-09 | R1B | Blocked | 067–070 referrals only. LC-02–08 → isolated release rehearsal and regression gates |
| LC-10 | R3 | Deferred | 067–070 referrals only. LC-09 and pilot evidence → portal and suppressed reporting |
| LC-11 | R3 | Deferred | 067–070 referrals only. LC-10, contracts and paid-service approval → billing and campaigns |
| LC-12 | R3 | Deferred | 067–070 referrals only. LC-08/09, RG-07/13 and provider approval → affiliate and funded rewards |
| LC-13 | R3 | Deferred | 067–070 referrals only. LC-09 and validated cohorts → experiments and regional expansion |
| RI-01 | R0 | Verified | Read-only inventory and mapping present in RI report. External approvals remain open. |
| RI-02 | R1B | In progress | 008, 041–043, 074 partial. Identity and RLS → event, occurrence and delivery keys |
| RI-03 | R1B | In progress | 008, 041–043, 074 partial. RI-02 → runner, leases, replay, budgets and alarms |
| RI-04 | R1B | In progress | 008, 041–043, 074 partial. RI-02 → preferences, safe projections and read state |
| RI-05 | R1B | Blocked | 008, 041–043, 074 partial. RI-03/04 and LE-05/06 → LE-07 due, edit and cancellation |
| RI-06 | R1B | Blocked | 008, 041–043, 074 partial. Stable offer and rights → approved watch contract |
| RI-07 | R1B | Blocked | 008, 041–043, 074 partial. RI-03/06 → one approved feed, checks, history and change alerts |
| RI-08 | R1B | In progress | 008, 041–043, 074 partial. RI-04, CE-09 and group access → answer, followed area and shared activity |
| RI-09 | R1B | Blocked | 008, 041–043, 074 partial. RI-04, CE-10 and approved offers → impact and consented offer adapters |
| RI-10 | R1B | In progress | 008, 041–043, 074 partial. RI-04 → accessible centre and authorised links |
| RI-11 | Conditional | Deferred | 008, 041–043, 074 partial. RI-04, provider and compliance review → optional digest |
| RI-12 | R2 | Deferred | 008, 041–043, 074 partial. Eligible consented events and RG-12 → experiments |
| RI-13 | R1B | Blocked | 008, 041–043, 074 partial. All enabled launch paths → isolation, recovery and accessibility |
| RG-01 | R0 | Verified | Read-only inventory and mapping present in RG report. External approvals remain open. |
| RG-02 | R1B | Blocked | 044 and 095 adjacent only. RG-01 and founder approval. Restricted manual register, funding, terms |
| RG-03 | R2 | Deferred | 044 and 095 adjacent only. CE-09 and durable outbox. Source contracts, consumer and qualification keys |
| RG-04 | R2 | Deferred | 044 and 095 adjacent only. RG-03. Accounts, immutable posting functions, RLS and reconciliation |
| RG-05 | R2 | Deferred | 044 and 095 adjacent only. RG-04. Policy versions, holds, cap counters, funded issuance and reversal |
| RG-06 | R2 | Deferred | 044 and 095 adjacent only. RG-03. Separate XP postings, revocation and recognition |
| RG-07 | R2 | Deferred | 044 and 095 adjacent only. RG-04 and central entitlements. Catalogue, stock, debit, grant and failure reconciliation |
| RG-08 | R2 | Deferred | 044 and 095 adjacent only. RG-05 and auth. Pair attribution, activation proof, holds and two-sided posting |
| RG-09 | R2 | Deferred | 044 and 095 adjacent only. RG-05 and CE-08. Funded missions, claims, submissions and review |
| RG-10 | R2 | Deferred | 044 and 095 adjacent only. RG-06–09 and CE-10. Accessible member views, claims, history and appeals |
| RG-11 | R2 | Deferred | 044 and 095 adjacent only. RG-04–09. Reviewer permissions, fraud queue, independent appeals, audit and pause |
| RG-12 | R2 | Deferred | 044 and 095 adjacent only. RG-02 and consented baseline. Exposure, cohort separation and cost reporting |
| RG-13 | R2 | Deferred | 044 and 095 adjacent only. RG-03–12. Isolation, races, failure, recovery and release rehearsal |

**Totals** — In progress 46, Blocked 32, Deferred 64, Verified 5, Ready 1. These classifications confer no release approval.
# Phase 05 · Dynamic Property Details

The existing Property Passport now exposes an isolated, feature-flagged Pulse preview under `NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW=fixture`. Example statuses are linked to existing demo listing IDs, remain explicitly temporary, and do not modify durable rent, availability or property history. The details page retains seen/unseen state in session storage, supports media and position restoration, and continues to expose Save, Compare and existing passport evidence when no status exists. No public publication, status persistence, media upload or property identity resolution was added.

# Phase 06 · Saved Properties, Watching and Collaborative Decisions

A separate `NEXT_PUBLIC_PROPERTY_WATCHING_PREVIEW=fixture` preview adds account-scoped mock watching controls to Property Passport, Saved-property update indicators, dynamic comparison change context and fixture notification cards. Saved and watched identities remain separate. Group snapshots and votes are not modified. Existing live notification RPCs and Supabase library/group writes remain unchanged. No persistent watch table, notification worker or live status delivery was introduced.

# Retroactive Phase 04 · Pulse Discovery

The repository now includes a fixture-only Pulse Discovery homepage carousel and dedicated `/pulse` feed behind `NEXT_PUBLIC_PULSE_DISCOVERY=fixture`. The frontend uses deterministic grouping and strict-before-ranking intent matching, explains matched and unknown requirements, restores seen-state and viewer position in tab storage, and provides direct saved/comparison, share, hide, feedback and report controls. It reuses existing property cards, catalog IDs, intent contracts, library state and the Property Passport. No production recommendation, media upload, analytics or publishing infrastructure was added.

# Phase 04–06 reconciliation

The reconciliation audit is complete for the frontend scope. Pulse Discovery and Property Passport share seen-state and position restoration; Pulse, Saved, Passport and discovery share saved-state adapters. Invalidation, next-property navigation, touch/keyboard controls, household preview sharing, cursor contracts, preferred ranking and React Native preview entry are implemented. Web and mobile typechecks pass; focused web and mobile tests pass. Production persistence, live delivery and server-authorised sharing remain backend-authorised work. See [phase04-06-reconciliation.md](/Users/fabulousugo/cribwise/docs/audits/phase04-06-reconciliation.md).

# Phase 07 · Professional Analytics and Demand Intelligence

A feature-gated `/professional-analytics` workspace now presents simulated portfolio, property, status and anonymised demand metrics for landlord and agent roles. It distinguishes total events from unique users, suppresses cohorts below ten observations and explicitly labels data as simulated. No production event pipeline, billing entitlement or individual renter data was added.

# Phase 08 · Frontend freeze

Phase 08 documentation and freeze evidence are recorded in [docs/freeze-phase08/README.md](/Users/fabulousugo/cribwise/docs/freeze-phase08/README.md). Web typecheck, build, web Vitest, mobile typecheck/tests, bundle secret scan, API/Living smoke and the rerun Chromium suite passed. The full Chromium rerun passed 150 executed cases with 3 skips. No frontend release-blocking defect was established. Live staging, RLS replay and backend integration remain blocked by missing authorisation and infrastructure.

# Phase 09A · Database, Identity and Authorization

Additive migrations 107–112 are implemented and replayed locally. They establish housing intention persistence, Pulse status/media, durable property watches, professional aggregate events, a transactional outbox and retention boundaries. Migration, RLS, recovery and restore suites pass. No staging or production migration was applied. See [phase09a-database.md](/Users/fabulousugo/cribwise/docs/specifications/phase09a-database.md).

# Phase 09A · Database, Identity and Authorization

Additive migrations 107–112 are implemented and replayed against disposable PostgreSQL. They add housing intentions, Pulse status/media, property watches, professional analytics, transactional outbox and retention foundations. Migration and RLS suites pass locally. No staging or production migration was applied.

See [phase09a-database.md](/Users/fabulousugo/cribwise/docs/specifications/phase09a-database.md).
