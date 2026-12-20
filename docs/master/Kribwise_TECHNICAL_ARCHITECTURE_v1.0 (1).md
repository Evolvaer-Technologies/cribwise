# Kribwise — Master Technical Architecture

**KW-D03 | v1.0 | 20 December 2026 | Draft for technical approval**

Evolvaer · England-first · Companion: KW-D02 Master PRD v1.0

## 1. Authority and baseline

This architecture translates the 62 PRD requirements into proposed engineering boundaries. It uses the PRD and the supplied 18 December 2026 technical audit (revision `a6c8c06`). The live repository was not available for inspection during this consolidation. The audit reports a successful direct TypeScript check, not a production build or live database/security verification. All new schemas, routes, packages and operational targets below require reconciliation before implementation. Preserve existing `cribwise_` database names and `@evolvaer` workspace identifiers.

| Existing audited foundation | Architecture action |
|---|---|
| Next.js App Router, React, TypeScript, npm workspaces | Retain modular monolith |
| Supabase Auth, browser client, RLS | Retain; test ownership and membership boundaries |
| Published catalogue, editable URL imports, manual comparisons | Add adapters and canonical identity; preserve existing IDs |
| Private library JSONB and group comparison snapshots | Version payloads; migrate additively |
| Local demo votes, chat and community | Isolate from genuine evidence; replace incrementally |
| Deterministic comparison insights and AI question classifier | Retain fallback; extend with typed authorised tools |
| Leaflet, Photon and OSM tiles | Retain subject to provider terms and capacity |
| GitHub Actions typecheck/build | Extend with unit, database, browser and security regression tests |

## 2. Architectural principles

- Modular monolith first; PostgreSQL is the authoritative persistence layer. No mandatory microservices, Kubernetes, Neo4j or separate Python inference service for R1.
- Domain engines are pure TypeScript wherever practical. Infrastructure adapters perform I/O; UI consumes typed read models rather than duplicating business rules.
- Financial arithmetic is deterministic. Evidence establishes facts. AI explains and proposes; it never silently publishes, merges properties, calculates authoritative money or commits users to decisions.
- Deny by default for private data and unapproved external redistribution. Every read model, cache and derived observation inherits access and licence restrictions.
- Additive migrations, versioned contracts, disabled-by-default feature flags, bounded jobs and rollback paths preserve existing users.

```mermaid
flowchart TD
  W[Next.js web] --> A[Application services and authorisation]
  M[Future Expo mobile] --> A
  B[Business and developer interfaces] --> A
  A --> D[Typed domain engines]
  D --> R[Repositories and authorised projections]
  R --> P[(PostgreSQL / Supabase)]
  P --> J[Durable outbox and workers]
  J --> E[Approved provider adapters]
  E --> J
  J --> R
  A --> S[Private object storage]
```

## 3. Technology and deployment boundaries

| Layer | Choice | Stage |
|---|---|---|
| Web | Existing Next.js App Router, React, TypeScript | R0 |
| Styling | Existing CSS/Tailwind; semantic tokens; Inter/Poppins | R0 |
| Database/auth/storage | Supabase PostgreSQL, Auth, Storage | R0/R1 |
| Runtime | Vercel web; supported Node LTS pinned consistently with CI | R0 |
| Jobs | PostgreSQL outbox, leased worker on approved scheduler/runtime | R1 |
| Spatial | PostGIS if available; provider abstraction | R2 |
| Retrieval | SQL/lexical first, optional pgvector with ACL filtering | R2/R4 |
| AI | Server-only provider adapter; existing classifier fallback | R1/R2 |
| Payments | Stripe hosted checkout, test mode first | R3 |
| Tests | Vitest, RTL, Playwright, pgTAP, axe-core; mocked providers | R0 |
| Mobile | Expo/React Native consuming versioned contracts | R4 |

Use distinct development, staging and production projects, keys, storage and provider budgets. Never point test fixtures at production. Browser receives publishable credentials only; service-role keys, AI/payment secrets and signing material stay server-side. Select worker hosting after measuring job duration and verifying runtime limits; do not rely on in-memory queues or post-response execution.

## 4. Repository and dependency structure

```text
apps/web/app/                     # routes and presentation
apps/web/lib/server/              # auth, repositories, application services
apps/web/lib/adapters/            # legacy and provider adapters
packages/contracts/               # versioned domain and API schemas
packages/design-tokens/           # existing tokens, semantic aliases
packages/property-core/           # identity, matching, evidence contracts
packages/cost-engine/             # pure monetary calculations
packages/intelligence/            # community, graph, explanation logic
packages/location-engine/         # routing scenarios and accessibility
packages/decision-engine/         # constraints and suitability
packages/household-engine/        # allocations and collective decisions
packages/commercial-core/         # entitlement and metering rules
packages/growth/                  # metrics and experiment contracts
infra/migrations/                 # additive SQL migrations and RLS
workers/                          # durable job execution, when justified
research/                         # authorised benchmarks and experiments
docs/master/                      # approved requirements and architecture
```

Paths are proposed; reuse existing modules. Dependencies flow UI → application service → domain contracts/engines; infrastructure implements ports. Engines must not import Next.js, browser APIs, Supabase or provider SDKs. Avoid cyclic dependencies and duplicate financial types. Keep server-only modules out of client bundles. Preserve current public routes and legacy exports.

## 5. Canonical data model

All new table names below are proposed suffixes under `public.cribwise_`; inspect existing migrations before creating them. UUID internal keys, UTC timestamps, explicit local timezone where relevant, foreign keys and scoped uniqueness constraints. Monetary amounts use integer minor units plus ISO currency. Use checked enums or validated lookup tables. JSONB is acceptable for versioned snapshots, not a substitute for ownership, foreign keys or validation.

| Entity | Key fields / relationships | Access |
|---|---|---|
| properties | id, type, canonical address reference, status | approved projection only |
| property_units | property_id, parent_unit_id, unit type, label | approved projection only |
| property_identifiers | entity reference, scheme, value, source, validity | restricted matching |
| property_offers | unit_id, source_id, external_id, rent basis, availability, validity | source/licence scoped |
| listing_property_links | legacy listing ID, canonical reference, match status | scoped |
| property_matches | candidate pair, method/version, confidence, review state | restricted |
| evidence_sources | provider, origin, source locator, licence policy | scoped/redacted |
| property_observations | subject, attribute, typed value, unit, valid/recorded times, status | evidence scope |
| observation_evidence | observation_id, source_id, source span/reference | inherits both |
| financial_scenarios | owner/group, horizon, currency, version | private/group |
| financial_items | scenario_id, category, amount, basis, status, evidence | private/group |
| calculation_snapshots | scenario/version, engine version, inputs/output hash | private/group |
| community_posts/comments | author, audience, content version, moderation state | audience scoped |
| community_observations | contribution reference, candidate claim, eligibility | restricted until approved |
| graph_relationships | typed source/target, validity, evidence, status | inherits endpoints |
| graph_dependencies | derived record, input record/version | restricted |
| preference_profiles | owner, explicit constraints, weights, version | private |
| household_requirements | group, approved shared requirements, version | group |
| allocation_proposals/ballots | group, proposal version, eligible voters, state | group scoped |
| jobs/outbox | event ID, type, payload reference, lease, retry, state | worker only |
| orders/entitlements/usage | account, product, payment reference, grant, ledger | owner/finance scope |
| organisations/memberships | organisation, actor, role, status | tenant scoped |
| programme_participants | programme, participant, sponsorship, voluntary milestones | restricted |
| api_clients/keys | organisation, key digest, scopes, expiry, environment | restricted |
| audit_events | actor, action, target reference, timestamp, outcome | restricted append-only |

```mermaid
erDiagram
 PROPERTY ||--o{ UNIT : contains
 UNIT ||--o{ OFFER : advertised_as
 UNIT ||--o{ OBSERVATION : described_by
 OBSERVATION ||--o{ OBSERVATION_EVIDENCE : supported_by
 EVIDENCE_SOURCE ||--o{ OBSERVATION_EVIDENCE : supplies
 SCENARIO ||--o{ FINANCIAL_ITEM : contains
 SCENARIO ||--o{ CALCULATION_SNAPSHOT : produces
 GROUP ||--o{ BALLOT : owns
 ORGANISATION ||--o{ PROGRAMME : operates
```

This diagram is conceptual, not executable DDL. Building, dwelling and room must remain distinct; never assume same postcode/address means same dwelling. Private imported offers cannot automatically become public catalogue records. Use reversible match decisions, original identifiers and redirects/aliases only after authorisation.

## 6. Shared contracts and evidence semantics

```ts
type Money = { minor: number; currency: 'GBP' }; // safe integer validated
 type Period = 'daily'|'weekly'|'monthly'|'quarterly'|'annual'|'one_off';
 type CostStatus = 'confirmed'|'estimated'|'included'|'unknown'|'not_applicable';
 type Scope = 'individual'|'room'|'household'|'whole_property'|'unknown';
 interface CostItem {
   amount: Money | null; period: Period; scope: Scope; status: CostStatus;
   recoverable: boolean; evidenceIds: string[]; effectiveFrom?: string;
 }
 interface EvidenceRef {
   id: string; origin: 'official'|'listing'|'user_private'|'user_shared'|'community'|'measurement'|'derived'|'demo';
   verification: 'unverified'|'corroborated'|'verified'|'disputed'|'retracted';
   visibility: 'private'|'group'|'public'|'restricted';
   recordedAt: string; observedAt?: string; expiresAt?: string;
   licencePolicyId: string; supersedes?: string;
 }
```

Use runtime validation at every trust boundary. Production currency contract should permit supported ISO codes, with GBP the only enabled R1 currency. Reject unsafe integer values, currency mismatches and invalid combinations (unknown amount cannot silently become zero). Preserve origin, verification and freshness as separate dimensions. A source can be official yet stale; a community claim can be corroborated but not independently verified. Coverage is not quality. Record valid time separately from recorded time; corrections supersede rather than silently overwrite historical facts, subject to retention/deletion rules.

## 7. Property investigation and enrichment pipeline

1. Accept bounded authorised HTTP(S) URL or manual input; preserve current editable review workflow.
2. Validate destination, DNS and resolved addresses; pin connection, revalidate redirects, block private/reserved addresses and unsafe ports; enforce total deadline, byte and concurrency limits. Existing 1 MB HTML cap and three-redirect limit are baseline controls to preserve and test.
3. Extract candidates with source locator, retrieval date, original text and explicit price basis. Ambiguous or unsupported extraction returns manual review, not invented values.
4. Match identifiers and normalised addresses; exact approved identifiers may establish matches; fuzzy candidates require review. Never automatically merge separate units.
5. Save private investigation, enqueue eligible enrichment using canonical subject and source policy.
6. Provider adapter returns success/partial/not_found/ambiguous/unsupported/restricted/rate_limited/unavailable/failed; validate and store observations with evidence.
7. Rebuild authorised passport projection; show unknown, stale, disputed and unavailable sections independently. Existing comparisons remain usable if providers fail.

Provider registry records jurisdiction, allowed purposes, attribution, retention, redistribution, rate limits, cost, credentials owner and approval state. Candidate sources: EPC Open Data, VOA/local councils, Ofgem, OS Open UPRN, Ofcom, EA, BODS/NaPTAN and approved rail/map providers. No access or redistribution rights assumed. OS Open UPRN is not a complete address lookup. Council band assisted lookup and user-confirmed input are R1 fallbacks. Never infer band from EPC or average local charges.

## 8. True Cost Engine

Pure functions take versioned scenario inputs and return itemised totals, assumptions, coverage and warnings. Use exact integer/scaled decimal arithmetic, explicit rounding policy and deterministic remainder allocation. Annualised weekly rent = weekly × 52; monthly equivalent = annualised / 12. Dated contracts use actual agreed payment schedule or explicitly defined proration, not annualised approximation. Distinguish individual/room/whole-property basis, recurring costs, nonrecoverable one-offs, recoverable deposits and prepaid rent. Prepaid rent is cash timing, not extra rent. Included bills and caps are explicit; missing values remain unknown.

Energy scenario = consumption × unit rate + applicable standing charges over dated period, separately by fuel; reference tariffs are not actual bills. Council tax uses applicable band, authority/parish, financial year and user-entered liability/contribution scenario; no automatic exemption eligibility. Commute uses user-entered fares and trip frequency initially; time valuation separate from cash. Household splits must sum exactly to total pence and require explicit agreement.

Regression fixtures: Oak £142 × 51 = £7,242; Mill (£128 + £18) × 44 = £6,424. Mill is £818 cheaper over its own shorter contract, Oak £4 cheaper per week; show seven-week coverage gap. Never rank contract totals as equivalent horizons without disclosure. Example £850 rent + £130 council + £100 energy + £30 water + £30 broadband + £100 travel = £1,240/month. Low/central/high scenarios are assumptions, not statistical confidence intervals unless calibrated.

## 9. Community and graph intelligence

Persist real posts, replies, reports, moderation actions and audience membership before extraction. Demo origin is excluded at ingestion, aggregation and evaluation. Private group discussion and uploaded bills are not public evidence by default. Purpose eligibility, lawful basis, withdrawal and source licence checked before processing. Remove metadata from eligible public media; private storage uses scoped signed URLs and validated upload limits.

Pipeline: eligible contribution → outbox → bounded extraction → candidate claims with source spans, negation, uncertainty and context → entity resolution → moderation/validation → corroboration or contradiction → comparable aggregate → authorised passport/graph projection. LLM output is untrusted candidate data. No arbitrary writes or automatic publication. Reputation is category-specific, evidence-based and neutral for new contributors; no popularity or payment weighting. Aggregate comparable periods, scope and cost types; suppress small samples and differencing attacks. Record count, dates, spread, disagreement and methodology. Withdrawn evidence invalidates dependent projections.

Graph uses typed PostgreSQL relationships (CONTAINS, LOCATED_IN, SUBJECT_OF_OFFER, SUPPORTED_BY, CONTRADICTED_BY, SUPERSEDES, DERIVED_FROM, DEPENDS_ON). Registry constrains endpoint types and visibility. Canonical tables remain authoritative; graph references them rather than duplicating private data. Bounded SQL queries and materialised/read projections only; no public arbitrary graph query. Dependency DAG tracks input versions; newer projections cannot be overwritten by stale jobs. Historical snapshots are retained only where lawful and authorised.

## 10. Location, individual and household engines

Location: distinguish exact coordinates, postcode centroid and approximate area; never present straight-line distance as journey time. Route adapters accept authorised destinations, travel mode, local date/time, Europe/London timezone, arrive/depart semantics and accessibility needs. Overnight shifts require separate outbound/return feasibility and DST handling. Distinguish no route, unknown, provider outage and timetable estimate. Manual journey fallback. Private workplaces and precise residential origins never enter public projections or analytics. Environmental and amenity information is contextual, not safety or school/GP eligibility guarantees.

Individual decision: evaluate hard constraints as satisfied/violated/unknown/not applicable before scoring. Normalise comparable attributes; compute weighted suitability separately from evidence coverage. Unknown mandatory requirements cannot pass silently. Show Pareto alternatives and sensitivity; preference changes require user confirmation and versioning. No protected-attribute proxies or demographic steering.

Household: distinguish member, participant and occupant; owner role does not grant access to private budgets/workplaces. Explicit sharing or private evaluation, suppress inferential disclosure in small groups. Equal/custom split first; income/room/hybrid later. Candidate fairness objective H=(1−lambda)mean+lambda min is experimental, not validated. Voting, suitability, consensus and explicit final decision are distinct. Proposal changes invalidate prior approvals; transactionally enforce ballot eligibility and version. No payment transfer or legal commitment.

## 11. AI and proactive intelligence

Retain existing no-key deterministic explanation. Server tool registry exposes typed read-only functions for authorised passport, cost, location and decision results. Authorise every tool call and retrieval result, not just initial session. Structured facts first; optional lexical/vector retrieval later with ACL filtering before and after search. Treat listing text, community posts and documents as untrusted data, never instructions. Limit context, output, time, retries and spend; redact logs; validate numerical claims against deterministic outputs and citations against accessible evidence. Provider retention terms require review; store:false is not a zero-retention guarantee. Private tenancy analysis opt-in, jurisdiction and clause/page references, no legal advice. No autonomous commitments.

Alerts: versioned source change → outbox → materiality comparison → authorised subscription → deduplicated delivery. Reauthorise at delivery, respect opt-outs, quiet hours and timezone; avoid sensitive lockscreen content. Periodic monitoring is not real-time. Provider outage does not imply listing removal. In-app first, email/push after approval. Expired entitlements pause premium monitoring without deleting user records.

## 12. API design

Internal Next.js route handlers use `/api/...`; future commercial `/v1/...` may map to `/api/v1/...` through an explicit tested rewrite. Paths below are proposed, not existing endpoints. Validate schemas, auth, resource scope and licence on every operation. Use bounded cursor pagination, stable error codes, request IDs, idempotency keys for retryable writes, optimistic versions for edits and no raw provider errors.

| Route | Method | Stage / access |
|---|---|---|
| /api/extract | POST | existing; hardened guest quota |
| /api/properties/:id/passport | GET | R1 authorised projection |
| /api/properties/:id/evidence | GET | R1 scoped evidence |
| /api/costs/calculate | POST | R1 bounded guest/auth |
| /api/costs/compare | POST | R1 bounded guest/auth |
| /api/scenarios | GET/POST | R1 owner |
| /api/community/posts | GET/POST | R2 audience/moderation |
| /api/groups/:id/ballots | GET/POST | R2 membership/role |
| /api/decisions/evaluate | POST | R2 owner/group scope |
| /api/assistant | POST | R2 authenticated quota |
| /api/commercial/checkout | POST | R3 authenticated |
| /api/webhooks/stripe | POST | R3 verified signature |
| /api/business/:id/programmes | GET/POST | R3 tenant RBAC |
| /v1/properties/:id/passport | GET | R4 licensed API key |
| /v1/costs/estimate | POST | R4 licensed/metered |
| /v1/location/commute | POST | R4 licensed/metered |

Response example: `{"version":"1","request_id":"...","data":{},"metadata":{"methodology_version":"1","evidence_ids":[],"coverage":"partial","as_of":"..."}}`. Errors use 400 invalid, 401 unauthenticated, 403 forbidden, 404 absent or concealed resource, 409 version conflict, 429 quota with Retry-After, 503 temporary unavailable. Do not expose existence of private resources through errors. Commercial keys opaque, one-time reveal, hashed/HMAC digest, scoped, rotatable and revocable; separate sandbox/prod. No private employee/group/user data or raw community posts in API. Licence restrictions propagate through derived data and caches.

## 13. Security and privacy boundaries

| Actor | Allowed scope | Explicit denial |
|---|---|---|
| Anonymous | published projections, bounded guest calculations | private library, group records |
| Account owner | own records, authorised shares | other accounts |
| Group member | explicitly shared group records | private member finances/documents |
| Removed member | own independent account | future group reads, realtime, signed URLs |
| Employer coordinator | programme and voluntary authorised milestones | personal searches, budgets, documents, suitability |
| API client | licensed scoped projections | private records, arbitrary graph queries |
| Moderator | assigned reports and necessary evidence | unrelated private records |
| Worker | narrowly scoped service operations | unrestricted user-facing access |

RLS on every exposed table; server resource authorisation in addition. Test anon, owner, second account, member, removed member, cross-tenant and service roles. Review SECURITY DEFINER functions for fixed search_path and explicit checks. Storage, realtime, exports and caches enforce equivalent access. Signed URLs short-lived; revocation prevents future access but cannot recall downloaded copies. Rate limits shared across instances; bounded streaming bodies, total deadlines, concurrency and spend caps. No raw secrets, addresses, private messages or financial payloads in general telemetry. Threat model SSRF, injection, IDOR, tenant leakage, abuse, prompt injection, malicious media and payment replay. Account recovery/deletion, data export, retention, correction and withdrawal require end-to-end tests and legal review.

## 14. Jobs, consistency and operations

Use transactional outbox where state change and event must commit together. Job fields: id, event/type, subject reference, input version, idempotency key, state, attempts, next_run_at, lease_owner, lease_until, last_error_code. Claim transactionally (e.g. SKIP LOCKED), bounded lease/heartbeat, exponential backoff with jitter, max attempts, dead-letter review and replay. Assume at-least-once execution; idempotent writes and unique keys. Recheck permissions/licence before processing and publishing. Use optimistic version checks to prevent stale writes. Do not put sensitive full payloads in job logs. Cache by subject, version, jurisdiction, audience, licence and methodology; invalidate on corrections, withdrawal, access change or provider expiry.

Monitor queue age, provider failures, latency, request volume, cost, auth failures, import success, stale projections and payment reconciliation. Separate operational telemetry from product analytics. Proposed pilot targets (not SLA): cached lookup p95 300ms, bounded comparison p95 500ms, 95% eligible projection refresh within 60s under tested load; measure before committing. Backups and restoration drill required; proposed RPO 1h/RTO 4h subject to actual hosting plan. Document incident owner, rollback, credential rotation and support escalation.

## 15. Commercial, business and growth boundaries

Stripe hosted checkout; verified raw-body signatures, durable webhook inbox, idempotent processing and reconciliation. Separate order, payment, refund/dispute and entitlement states. Usage ledger atomically reserves/consumes/releases quota; enforce on server, no unexpected overages. Proposed nonrenewing Move Pass £9.99/30d and report £3.99 are hypotheses. Employer sponsorship grants independent user access; tenant RBAC, voluntary participation, restricted workplace addresses, no screening/surveillance. Aggregate reporting minimum cohort threshold proposed 10, plus differencing safeguards. Commercial API disabled until rights and unit economics validated. Affiliate revenue cannot affect rankings.

Analytics typed event schemas, real/demo/test origin, consent and purpose controls; no private addresses, income, documents or chat content. Verified revenue from payment ledger, not client events. Public SEO only for approved useful evidence-backed pages; robots is not access control. Share snapshots require preview, expiry/revocation and private fields excluded by default. Experiments cannot weaken privacy/security or essential disclosures.

## 16. Testing and release gates

| Gate | Required evidence |
|---|---|
| R0 | Existing routes/imports/library/groups/export/demo regression; RLS tests; SSRF and AI quota tests; CI build; flags off |
| R1 | Identity ambiguity/idempotency; passport partial states; approved EPC/council fallback; deterministic financial fixtures; evidence visibility; guest and account flows; accessibility |
| R2 | Persistent real community; moderation/withdrawal; graph invalidation; commute uncertainty; preference/ballot concurrency; group revocation |
| R3 | Test checkout/webhook replay/refund/entitlement; employer cross-tenant tests; legal/provider approval; support and cost caps |
| R4 | Licensed API sandbox, scoped keys/quotas, privacy and load tests; measured demand before mobile/international expansion |

CI: pinned supported Node, npm ci, generated Next route types/typecheck, unit tests, disposable database fresh and upgrade migrations, integration tests with mocked providers, browser smoke, accessibility checks and production build. Manual keyboard/screen reader and responsive 320/375/768/1280 checks; WCAG 2.2 AA target not certification. Test light/dark/system themes and preserve current royal blue #304FFE, charcoal #12121B, yellow #FFDA51. Staging smoke and explicit release approval; deploy additive schema before compatible code; rollback code/flags without destructive down migrations. Document recovery for irreversible changes. Never run live provider calls or payments in CI.

## 17. PRD traceability and implementation sequence

| PRD IDs | Workstream | Architecture sections | Release |
|---|---|---|---|
| 01–06 | Engineering/identity | 1–7,13,16 | R0/R1 |
| 07–10 | Passport | 5–7,12 | R1 |
| 11–15 | Official data | 7,8 | R1/R2 |
| 16–22 | True cost | 6,8 | R1 |
| 23–28 | Community | 9,13 | R2 |
| 29–32 | Graph | 9,14 | R2 |
| 33–36 | Location | 10 | R2 |
| 37–39 | Individual decision | 10 | R2 |
| 40–43 | Household | 10,13 | R2 |
| 44–47 | AI/alerts | 11,14 | R1–R4 |
| 48–50 | Commercial | 15 | R3 |
| 51–54 | Employer/API | 12,13,15 | R3/R4 |
| 55–56 | Governance | 13–15 | continuous |
| 57–58 | Production | 14,16 | continuous |
| 59–62 | Growth/outcomes | 15,16 | continuous |

Critical path: repository reconciliation → regression/security baseline → shared identity/evidence/money contracts → additive schema and legacy adapters → read-only passport → assisted official data → cost engine and comparable horizon → deterministic explanations → R1 pilot. Community/graph/location/household follow independently gated slices. Preserve existing groups during R1. The 455-hour six-month capacity assumption is not a validated workload estimate; size tasks after reconciliation and defer R2/R3 if necessary.

## 18. Architecture decision register and open approvals

| ADR | Proposed decision | Revisit trigger |
|---|---|---|
| ADR-001 | Modular monolith | measured independent scaling/ownership need |
| ADR-002 | PostgreSQL graph relationships | benchmark proves unacceptable query performance |
| ADR-003 | Deterministic cost engine | never delegate authoritative arithmetic to LLM |
| ADR-004 | Assisted council lookup first | approved reliable automated access |
| ADR-005 | Durable PostgreSQL jobs | measured queue throughput/operational constraint |
| ADR-006 | Guest-first R1 | abuse/privacy or activation evidence |
| ADR-007 | Community/advanced household not R1 blockers | founder approval and capacity review |
| ADR-008 | API redistribution default deny | verified source-specific rights |

Open: current repository state; provider licences and pricing; worker hosting and Supabase extensions/backup plan; account recovery/deletion implementation; legal/privacy review; actual engineering capacity; approved commercial pricing; moderation staffing; exact API and schema contracts after inspection. No production deployment, migrations, tests or provider validation performed in creating this document.

## 19. Codex handoff

Place this document at `docs/master/TECHNICAL_ARCHITECTURE.md` alongside the PRD. First task is S1-01 read-only reconciliation: inspect repository and migrations, map PRD and existing KW/sprint IDs to actual code/tests, record commit and evidence, identify conflicts and blockers, propose smallest independently executable R0 task. Do not create every proposed package/table or activate providers. For each approved task: branch, narrow implementation, tests, security review, migration compatibility, staging validation, rollback notes and documentation. Report actual results and unverified assumptions. Next deliverable KW-D04 master backlog must preserve authoritative task identifiers and reconcile duplicate requirements rather than inventing a new parallel backlog.
