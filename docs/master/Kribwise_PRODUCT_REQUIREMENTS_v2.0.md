# Kribwise — Master Product Requirements Document

**KW-D02 | v2.0 | 23 December 2026 | Draft for founder approval**  
Evolvaer · England-first · January–June 2027 validation period  
Proposed owner: Innovation & Research Lead

## 1. Purpose and authority

Kribwise is an independent housing intelligence and decision-support platform, open to all renters, not a replacement property advertising portal. Its three first-class experiences are Discover, Community and Living, supported by shared intelligence. Understand, Compare and Decide remain core user capabilities. This document consolidates the fifteen planned workstreams into product-level requirements. Detailed sprint tasks remain subordinate implementation specifications; the master backlog must reconcile their existing identifiers. PRD identifiers below are new requirement references, not replacements for KW or sprint task IDs.

Source basis: the previously discussed Master Product Blueprint, sprint specifications and reported 18 December 2026 audit (commit a6c8c06). No fresh repository inspection, live provider validation or legal review was performed for this consolidation. All new requirements are proposed, not completed functionality. Conflicts are resolved provisionally through the release boundaries below, subject to founder approval.

## 2. Objectives and non-goals

- Reduce time and uncertainty in housing investigations; expose costs beyond headline rent; support informed individual and shared decisions.
- Build a reusable, evidence-backed property intelligence layer with longitudinal observations and measurable research outcomes.
- Validate consumer willingness to pay and employer demand before investing in large-scale infrastructure.
- Do not act as a letting agent, guarantee availability, provide regulated financial or legal advice, execute tenancy agreements, transfer household funds, sell private user information or rank homes according to affiliate payments.
- No nationwide listing scraping programme, native app, commercial API or comprehensive automated provider coverage is required for first release.

## 3. Users and jobs to be done

| User | Job | Success condition |
|---|---|---|
| Professional / shift worker | Compare affordable homes around work | Understand monthly costs and feasible journeys |
| Student | Compare weekly rent and contract lengths | See coverage gaps and move-in cash |
| House sharer / couple | Agree on a home and contributions | Shared shortlist and explicit agreement |
| Family / newcomer | Understand unfamiliar costs and local services | Plain-language evidence and actionable questions |
| Community contributor | Share viewing or resident findings | Control audience and correct contributions |
| Employer coordinator | Support voluntary relocation | Sponsor access without seeing private decisions |
| API customer | Retrieve permitted structured intelligence | Versioned, licensed and metered responses |
| Moderator / administrator | Resolve reports and operational issues | Restricted, auditable actions |

## 4. Release boundaries and priorities

P0 = minimum public launch capability; P1 = subsequent validated enhancement; P2 = advanced commercial expansion; P3 = future. A restricted intelligence beta may precede public launch, but must not be represented as the full product. Mixed requirements retain their IDs; the launch subset is specified below.

| Release | Scope | Gate |
|---|---|---|
| R0 | Foundations, security, reconciliation | Regression and access tests pass |
| R1a | Restricted Discover beta: passport, costs, comparisons | Evidence and arithmetic verified |
| R1b | Public lifecycle launch: Discover, Community, Living, all ten retention capabilities | Moderation, privacy, monitoring rights, impact and notification tests pass; real offers available |
| R2 | Rewards, missions, richer evidence extraction, preferences and optimisation | Fraud, consent and research validation |
| R3 | Paid consumer, local business and employer pilots | Commercial and legal approval |
| R4 | Advanced AI, API, native mobile, international | Demand, rights and capacity validated |

## 5. User experience and information architecture

Primary navigation: Home, Discover, Community, Living and Groups; account and notifications accessible globally. Home adapts to user-selected searching, moving or living journeys. Preserve existing routes and deep links; introduce passport, tools and area routes additively. Guest users may import, manually enter, calculate and compare without registration; explain transient storage and offer account migration without silent publication. Authenticated users can save, export, correct and delete their records. Group sharing requires a preview and explicit selection. Public pages contain only approved publishable data.

Design: royal blue #304FFE, charcoal #12121B, golden yellow #FFDA51, slate #26293A, pink #FF79A8, green #219C70; Poppins headings and Inter body. Preserve light/dark/system themes and existing semantic tokens until reconciled. Support 320, 375, 768 and 1280px layouts, keyboard navigation, visible focus, screen readers, reduced motion, accessible charts and non-colour status labels. All screens need loading, empty, partial, unavailable, error and retry states where relevant. No fabricated activity or statistics.

## 6. Functional requirements and acceptance criteria

Each entry specifies required behaviour and a minimum acceptance test. Detailed engineering tests and task dependencies belong in the master backlog.

### 6.1 Engineering and identity (S1; KW-101–108, KW-301–312)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-01 P0 | Preserve current routes, imports, library, groups, exports and demos through additive changes. | Regression fixtures and existing links work after migration. |
| PRD-02 P0 | Support email authentication, configured OAuth, account recovery and deletion; verify session and resource ownership. | Anonymous and second-account requests cannot read private data; recovery/deletion tested. |
| PRD-03 P0 | Import authorised HTTP(S) listing URLs and permit manual entry when extraction fails. Preserve source URL, retrieval date and editable fields. | Block unsafe destinations, oversized requests and redirect bypass; blocked/monthly/ambiguous pages offer manual fallback. |
| PRD-04 P0 | Distinguish building, dwelling, room, listing and offer; use canonical IDs and source identifiers. | Two offers may refer to one dwelling; separate flats are not merged by address alone. |
| PRD-05 P0 | Suggest ambiguous matches for review; preserve original IDs and reversible merge history. | Repeated imports are idempotent; uncertain matches do not auto-merge. |
| PRD-06 P0 | Record evidence origin, verification, visibility, source date, expiry and licence. | Unknown, disputed, stale and restricted facts remain distinguishable. |

### 6.2 Digital Property Passport (S2; KW-401–420)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-07 P0 | Display property/unit/offer identity, authorised images, source links, rent, deposit, contract and availability status. | User can distinguish property facts from advertised offer and private edits. |
| PRD-08 P0 | Show financial, energy, council tax, utility, location and evidence sections; expand with connectivity, environment, community and history. | Missing sections show unknown/unavailable, never fabricated zero or verified status. |
| PRD-09 P0 | Provide evidence drawer, dates, assumptions, correction request and completeness indicator. | Each material claim links to its eligible source; completeness is not presented as property quality. |
| PRD-10 P0 | Save, compare and share eligible passport snapshots. | Sharing preview excludes private notes, budgets and workplaces by default; revoked links cease serving data. |

### 6.3 Official data (S3; KW-501–508)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-11 P0 | Retrieve or assist lookup of EPC rating, certificate date and scope from authorised sources. | Ambiguous unit or unavailable provider does not create a verified match. |
| PRD-12 P0 | Support council tax band, authority, financial year, parish where relevant, charge and contribution scenarios. | Assisted lookup works if no approved API; discount/exemption not assumed; liability distinct from contribution. |
| PRD-13 P0 | Support dated energy reference rates and standing charges; manual user inputs if unavailable. | Gas/electricity separately calculated; EPC not treated as actual usage or tariff. |
| PRD-14 P1 | Enrich water, broadband/mobile, geographic and environmental attributes where licensed. | Premises vs postcode precision, metering, coverage and dates visible. |
| PRD-15 P1 | Background enrichment uses bounded retries, cache, quotas, source-specific refresh and conflict handling. | Provider failure retains labelled last-known data; older job cannot overwrite newer version. |

Candidate sources: government EPC Open Data, VOA/local authorities, Ofgem, OS Open UPRN, ONS, Ofcom, Environment Agency, BODS/NaPTAN, authorised rail providers and OSM. Access, redistribution, attribution, coverage and price must be checked. OS Open UPRN is not a full address lookup. No commercial redistribution by default.

### 6.4 True Cost Engine (S4; KW-601–612)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-16 P0 | Use integer minor currency units and explicit period, scope, basis, status and effective dates. | Weekly/monthly/annual conversions distinguish annualised estimates from dated contractual payments. |
| PRD-17 P0 | Itemise rent, council tax, energy, water, broadband and other recurring expenses; support included/capped/unknown/NA. | Unknown never silently becomes zero; included bills not double counted. |
| PRD-18 P0 | Compare compatible occupancy, currency and time horizons; show contract coverage gaps. | £142 × 51 = £7,242; £146 × 44 = £6,424; seven-week gap shown, not an equivalent annual saving. |
| PRD-19 P0 | Separate recoverable deposit, nonrecoverable one-off charges, prepaid rent and move-in cash. | Advance rent appears once in expenditure; deposit separate from recurring cost. |
| PRD-20 P1 | Model low/central/high scenarios, sensitivity, break-even, dated cashflow and affordability. | Assumptions visible; scenarios not described as statistical confidence intervals without validation. |
| PRD-21 P1 | Include user-entered commuting costs, frequency and optional time valuation separately. | Cash cost and time cost are not conflated; missing fares remain unknown. |
| PRD-22 P1 | Allocate household expenses using exact penny arithmetic and versioned agreements. | Shares sum exactly to total; uneven shares and remainder policy tested. |

Illustrative monthly fixture: rent £850 + council contribution £130 + energy £100 + water £30 + broadband £30 = £1,140. Two equal occupants = £570 each only if all inputs are whole-household costs. £980 recoverable deposit is separate. All fixtures synthetic.

### 6.5 Community (S5; KW-801–810, KW-901–912)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-23 P0 (basic) | Persist posts, replies, reactions and property/area tags with audience controls. | Reload retains real contributions; seeded demo data never enters real aggregates. |
| PRD-24 P0 (basic) | Collect structured viewing, resident and actual-cost observations; distinguish direct debit, estimate and actual expenditure. | Contributor can correct or withdraw; sensitive attachments private by default. |
| PRD-25 P0 (basic) | Provide reporting, moderation, appeals, secure media and publication controls. | Unapproved content cannot enrich public passport; moderator actions audited. |
| PRD-26 P1 | Extract eligible claims asynchronously with source spans, time, scope and uncertainty; resolve entities conservatively. | Negation and attribution retained; AI creates candidates, not authoritative facts. |
| PRD-27 P1 | Corroborate, deduplicate, detect contradictions and aggregate comparable observations with sample thresholds. | Conflicts remain visible; small samples suppressed; withdrawal invalidates affected projections. |
| PRD-28 P0 (basic) | Contributor reliability and feedback on contribution impact. | New users neutral; popularity, payment and protected traits do not determine credibility. |

### 6.6 Housing Intelligence Graph (S6; KW-1001–1010)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-29 P1 | Connect canonical entities, typed relationships, evidence, validity and recorded time in PostgreSQL. | Trace a derived claim to authorised source versions; no duplicate authoritative records. |
| PRD-30 P1 | Track dependencies, invalidation, historical versions and corrections. | Changed source marks dependent projection stale; older job cannot overwrite current result. |
| PRD-31 P1 | Provide bounded domain queries and read projections, not arbitrary graph queries. | Authorisation applies to entity, edge, evidence and cached projection; no indirect private disclosure. |
| PRD-32 P2 | Support compound structured discovery and validated rule-based insights. | Missing evidence cannot satisfy a mandatory filter; unsupported claims not generated. |

### 6.7 Location (S7; KW-1101–1114)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-33 P1 | Support manual and authorised routed journeys, multiple destinations, travel modes and schedules. | Straight-line distance distinguished from network travel; exact vs approximate precision shown. |
| PRD-34 P1 | Evaluate outbound and return journeys around shifts, overnight dates, timezones and buffers. | No service, unknown and provider outage distinct; DST and overnight fixtures pass. |
| PRD-35 P1 | Estimate fares using explicit frequency and verified eligibility; allow manual overrides. | Railcard/pass restrictions and unknown fare handled; no guarantee of live price. |
| PRD-36 P2 | Provide amenities, environmental and area comparisons with evidence. | Proximity not eligibility; no safety guarantees or demographic steering. |

### 6.8 Individual decisions (S8; KW-1201–1212, KW-1301–1314)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-37 P1 | Capture explicit requirements, budget, preferences, weights and destinations; allow reset. | Mandatory constraints evaluated as satisfied, violated, unknown or NA. |
| PRD-38 P1 | Score comparable options with transparent methodology; separate suitability from evidence coverage. | Unknown mandatory constraint not treated as satisfied; show reasons and trade-offs. |
| PRD-39 P2 | Support Pareto alternatives, scenarios and versioned preference adaptation. | User confirms suggested changes; no inference from protected characteristics or private unrelated data. |

### 6.9 Households (S9; KW-1401–1416)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-40 P0 (basic) | Preserve private groups/invites and add persistent shortlists, roles and shared requirements. | Removed member loses future access; private profile remains private even from owner. |
| PRD-41 P1 | Support equal/custom expense proposals, combined affordability and explicit member agreement. | Unknown budget not unlimited; proposal changes invalidate approvals; no contractual liability claim. |
| PRD-42 P0 (basic) | Persist ballots, votes and explicit decision records separately from suitability. | Ballot version and eligible voters fixed; abstention distinct; no automatic final decision. |
| PRD-43 P0 (basic) | Add private discussions, viewings, checklists, fairness-aware optimisation and conflict resolution. | Private budgets/workplaces not inferred from small-group outputs; no automatic relaxation of requirements. |

### 6.10 AI and proactive intelligence (S10; KW-1501–1526, KW-1601–1618)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-44 P0 | Explain facts, costs, uncertainty and next steps using deterministic templates first. | Works without AI key; exact amounts and periods preserved; evidence references visible. |
| PRD-45 P2 | Contextual assistant uses authorised typed tools and retrieval; no arbitrary SQL or URLs. | Prompt injection cannot grant access or execute writes; numerical claims validated against engine outputs. |
| PRD-46 P2 | Optional private tenancy document analysis with clause/page references and jurisdiction. | No legal guarantee; retention/deletion controls; document content not used for training by default. |
| PRD-47 P0 (basic) | Monitor authorised material changes and notify opted-in users. | Periodic checks not called live; unavailable not removed; deduplication, quiet hours and reauthorisation tested. |

### 6.11 Commercial (S11; KW-1701–1715, KW-2001–2012)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-48 P2 | Free essentials remain accessible; offer optional nonrenewing Move Pass and reports with transparent terms. | No forced subscription or hidden renewal; expired pass does not delete personal records. |
| PRD-49 P2 | Hosted checkout, verified webhook, idempotent fulfilment, entitlement and usage ledger. | Duplicate webhook cannot grant twice; refunds and reconciliation tested; server enforces access. |
| PRD-50 P2 | Private versioned reports and approved partner referrals. | Explicit share preview; affiliate disclosure; commission never changes suitability ranking. |

Proposed pricing hypotheses: individual pass £9.99/30 days, household £14.99/30 days, report £3.99. Plus £5.99/month and advanced Living £2.99/month deferred; basic Living remains free. Validate taxes, consumer terms, tenant fee restrictions and payment provider conditions before live launch.

### 6.12 Employer and API (S12; KW-1801–1818, KW-1901–1918)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-51 P2 | Organisation workspaces, roles, workplaces, shifts, programmes and sponsorship. | Cross-tenant isolation; employee account independent; offboarding preserves personal records. |
| PRD-52 P2 | Voluntary relocation support and privacy-safe aggregate analytics. | Employer cannot see private finances, preferences, documents, chats or housing decisions; suppress small cohorts. |
| PRD-53 P2 | Versioned commercial API with scoped keys, quotas, metering and permitted public projections. | Revoked key denied; licence checked through derived data; no private or raw community data exposed. |
| PRD-54 P2 | Synthetic sandbox, OpenAPI documentation and controlled design-partner pilot. | Separate credentials/data; no production redistribution before rights confirmed. |

Proposed employer £149/£299/£599 monthly tiers and £39 sponsored pass; API £49/£199/£599 tiers. These are hypotheses, not live offers.

### 6.13 Administration and governance (S13; KW-2201–2218)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-55 P0 | Restricted operational access, audit events, correction workflows, feature flags and privacy requests. | Least privilege; sensitive actions audited; no raw secrets in logs. |
| PRD-56 P1 | Moderation, provider health, job retries, identity review and commercial support dashboards. | Role separation; reversible actions where possible; no blanket private-data access. |

### 6.14 Production readiness (S14; KW-2401–2424)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-57 P0 | CI, staging, migrations, monitoring, backups, incident response and rollback. | Fresh and upgrade migration tests; restore drill; release approval and rollback documented. |
| PRD-58 P0 | Enforce request limits, resource-level authorisation, secret management, dependency checks and spend caps. | Abuse tests pass; no critical unresolved defects; provider outage degrades gracefully. |

### 6.15 Growth and outcomes (S15; KW-2301–2315)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-59 P0 | Privacy-aware typed analytics, guest activation, technical SEO and voluntary feedback. | Demo/bot/test events excluded; private routes not indexed; sensitive data excluded from analytics. |
| PRD-60 P1 | Public calculators, eligible area guides, shareable comparisons and journey lifecycle. | Reuse cost engine; thin or restricted pages not published; sharing revocable. |
| PRD-61 P1 | Record voluntary housing outcomes and actual cost feedback for eligible research. | Historical estimate version retained; category errors measured; withdrawal supported. |
| PRD-62 P2 | Referral, lifecycle messaging, controlled experiments and growth dashboard. | Consent and opt-out enforced; no false scarcity or fabricated metrics. |

### 6.16 Lifecycle and retention extensions (proposed new PRD IDs)

| ID / priority | Requirement | Acceptance |
|---|---|---|
| PRD-63 P0 | User-selected housing journey and adaptive dashboard | Switch modes without deleting records; no inferred status |
| PRD-64 P0 | Follow areas and local feed; Q&A and helpful feedback (extends 23) | Follow/unfollow changes feed; replies persist; report and block available |
| PRD-65 P0 | Private My Home profile | Other accounts cannot read address or tenancy details |
| PRD-66 P0 | Manual expenses, recurring items, budgets and monthly history | Exact minor-unit totals; edits and deletion recalculate; unknown not zero |
| PRD-67 P0 | User-defined tenancy and bill dates | Timezone-aware reminders; edit/cancel suppresses obsolete notifications |
| PRD-68 P0 | Shared notifications and optional digest | Deduplicate; respect quiet hours, consent, unsubscribe and access revocation |
| PRD-69 P0 | Saved listing price and availability history (extends 47) | Supported checks only; failed check distinct from delisting; timestamp visible |
| PRD-70 P0 | Basic household chat, shared lists, ballots and expense proposals (extends 40–43) | Membership checked on every read/write; no money transfers |
| PRD-71 P0 | Curated local offers and redemption codes | Real approved offers only; expiry, terms and sponsorship visible |
| PRD-72 P0 | Contributor impact events and dashboard (extends 28) | Unique eligible views and actual downstream use; no demo/bot/self inflation |
| PRD-73 P1 | Optional contribution of actual expense observations | Separate explicit permission; redaction and withdrawal; small samples suppressed |
| PRD-74 P1 | Compare recorded actuals with earlier estimates | Same period, scope and categories; missing values explicit |
| PRD-75 P1 | Non-transferable KribPoints and separate reputation XP | Idempotent award ledger; pending approval, caps, reversal and redemption audit |
| PRD-76 P1 | Qualified two-sided referral rewards | No self-referrals; reward only after genuine qualifying activity |
| PRD-77 P1 | Targeted missions and founding ambassadors | Budget reserved before offer; neutral eligibility; no reward for positive sentiment |
| PRD-78 P1 | Local business pilot and attribution | Approved offer owner, aggregate redemption counts, no private household data |
| PRD-79 P1 | Retention experiments and incentive-independent usage | Cohort metrics exclude bots/demos; rewarded and unrewarded behaviour distinguished |
| PRD-80 P2 | Advanced Living, partner cashback and forecasting | Separate consent, commercial approval, calibrated predictions and reconciliation |

Existing IDs remain authoritative for overlapping requirements; these extensions describe new acceptance boundaries, not duplicate implementation tasks. Basic PRD-28 means impact, not automated credibility scoring; basic PRD-43 means private discussion/checklist, not fairness optimisation. Basic PRD-47 means limited supported monitoring, not universal coverage. Advanced variants remain deferred.

## 7. Data and evidence rules

Every material observation must distinguish source origin (official, listing, private user, shared user, community, measurement, derived, demo), verification (unverified, corroborated, verified, disputed, retracted), visibility, effective date, retrieval date, expiry, methodology and permitted use. Verification does not imply freshness. Keep public, personal, household, organisational, research and operational domains separate. Explicit sharing is not blanket permission for training or redistribution. Enforce purpose and licence at ingestion, retrieval, aggregation, export and deletion. Retain historical snapshots only subject to applicable retention and privacy requirements.

## 8. Nonfunctional requirements

| Area | Requirement / proposed target |
|---|---|
| Security | RLS plus resource-level server checks; bounded import SSRF protections; no secrets in browser; test anon/owner/other/member/removed/admin |
| Privacy | Minimise data, purpose-specific access, correction/deletion/withdrawal, no sensitive analytics or lockscreen payloads |
| Accessibility | WCAG 2.2 AA target; automated and manual keyboard/screen reader tests; not a conformance claim |
| Performance | LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 at p75; cached lookup p95 300ms and comparison p95 500ms proposed, measure before claiming |
| Reliability | Proposed 99.9% availability, RPO 1h, RTO 4h subject to infrastructure and restore validation; not SLA |
| Financial correctness | 100% deterministic fixtures, exact penny allocation, explicit unknowns and rounding policy |
| Evidence | 100% published material claims traceable to eligible sources; no demo contamination |
| AI | Provider-independent, bounded cost/time, no-key fallback, scoped retrieval and output validation |
| Compatibility | Preserve existing public routes, IDs, exports and internal cribwise_ / @evolvaer identifiers unless approved migration |
| Observability | Redacted structured logs, job status, error rates, spend and alerting; no raw private content |

## 9. Architecture constraints

Retain Next.js App Router, React, TypeScript, npm workspaces, Supabase/PostgreSQL and Vercel. Modular monolith with pure domain engines, typed contracts, server adapters and durable background jobs. Evaluate PostGIS and pgvector only when justified. PostgreSQL graph relationships initially; no separate graph database or Kubernetes. Preserve existing Leaflet/map integration subject to provider terms. Use feature flags disabled by default for new risky capabilities. Proposed package boundaries must be reconciled with existing code rather than created speculatively. Detailed schema/API contracts belong in KW-D03.

## 10. Baseline and implementation status

Reported audit dated 18 December 2026: existing web app, email auth, configured OAuth, catalogue, URL extraction, manual/saved comparisons, private groups/invites, basic weekly costs, maps, themes and limited AI question classifier. Community posts, demo votes and messaging were nonpersistent prototypes. Canonical property passport, official enrichment, advanced costs, graph, adaptive ranking, payments, employer and API were planned. TypeScript check reportedly passed; live database, production build, OAuth, external providers, security and devices were not verified. Reconcile against current commit before assigning task completion.

## 11. Release validation and metrics

North star: Monthly Meaningful Housing Decisions, deduplicated by real journey and excluding demos/bots; define exact event eligibility before launch. Proposed six-month targets: 30 interviews, 100 beta users, 50 completed comparisons, 20 documented decisions, 50 eligible observations, 20 pass purchases, 20 report purchases, 15 employer interviews, 3 pilots and 1 paying employer. These are validation goals, not forecasts. Research targets: property matching precision ≥98%, claim extraction precision ≥95% and recall ≥85%, numerical extraction accuracy ≥98%, provenance and financial fixture correctness 100%, zero unauthorised disclosures in tests. Use labelled representative datasets, baseline comparisons and documented limitations. No endorsement or performance guarantee.

Release gate: approved scope, actual unit/integration/database/browser/accessibility tests, security and privacy review, provider rights, verified financial fixtures, monitoring, backup restoration, rollback, support and founder approval. Commercial release additionally requires payment reconciliation, legal review and cost controls. Research and commercial claims require measured evidence.

Additional north star: Monthly Meaningfully Engaged Residents (unique genuine residents recording an expense, managing a tenancy date, participating in a household or making a useful community contribution). Proposed pilot targets: D7 35%, D30 20%, contributor rate 25%, post-move D30 30%; define activation and cohort denominators before measurement. No claim these are benchmarks.

## 12. Capacity and dependencies

Planning assumption: one technical founder, 25h/week × 26 weeks × 70% = 455 effective hours. Revised allocation: foundations 45h, passport/data 50h, costs 40h, community 45h, Living 35h, monitoring 30h, households/impact 25h, offers/pilots 15h, navigation 15h, research 65h, testing 50h, contingency 40h (455h total). This is capacity, not estimated effort; reduce scope if tasks exceed it. £8,000 six-month budget scenario, not confirmed funding: £1,600 infrastructure/data, £1,600 marketing, £1,200 legal/privacy/IP, £800 testing, £1,200 research/pilots, £1,600 contingency. Salaries excluded. External dependencies: data licences, legal review, provider accounts, customer access, founder availability and current repository state.

## 13. Open decisions and change control

- Approve R1b lifecycle launch gate; decide whether to delay public launch or increase capacity if estimates exceed 455h.
- Confirm current repository baseline and actual engineering capacity/funding.
- Approve data providers, council tax assisted lookup, retention policy, moderation staffing and research eligibility.
- Validate pricing, entitlement limits, employer pilot scope and commercial API rights.
- Confirm founder roles and approval authority; obtain applicable legal review.
- Reconcile every PRD requirement to existing KW/sprint tasks in KW-D04; retain original IDs and mark superseded tasks explicitly.

Changes require a decision record with rationale, affected requirements, dependencies, privacy/security impact, effort, tests and approval. Codex must implement one approved task at a time, report actual tests and blockers, and never modify production or activate paid services without approval.

## 14. Future scope

Native Android/iOS via Expo, advanced Living, broader partner ecosystem, international jurisdiction adapters and advanced research infrastructure follow validated demand. Research, evidence collection and governance begin now, not at the end of the roadmap.

## 15. Growth and commercial validation addendum

England-first pilot: Chester, then Liverpool and Greater Manchester after local coverage and engagement are demonstrated. Initial audiences: shift workers, students/new arrivals, professionals and relocating households. Potential buyers include employers, recruiters, universities, property platforms and local businesses; none are confirmed. Founders recruit 100 genuine pilot users, approach 20 local businesses for five offer partners, and pursue 15 employer interviews, three pilots and one paying employer. Local business prices £19/£49 monthly and campaigns from £99 are hypotheses. Allocate a capped £500 three-month incentive experiment within existing marketing/research allowances, not additional funding. Do not reward signups alone or pay for favourable reviews. Track actual marginal reward costs and moderation effort. Core utility and impact remain free.

## 16. Approval

Draft only. Product, engineering, business and governance owners should review scope, priorities, assumptions and acceptance criteria. Next deliverables: KW-D03 Technical Architecture and KW-D04 Master Development Backlog, followed by research, commercial, execution and founder presentation documents.
