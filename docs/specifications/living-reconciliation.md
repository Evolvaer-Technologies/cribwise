# LE-01 · Kribwise Living reconciliation

**WS-07 · R0 review · 23 December 2026 · main at 8bfefde · proposed decisions**

**Hold R1b approval.** Retain My Home, its existing routes and the Supabase domain. The main gap is the distinction between a scheduled household obligation, an accepted share, a member contribution and a private recorded expense. Treating any one as another can overstate spending or disclose private records. Reuse the existing calendar and money logic while establishing a separate, owner-only recording boundary.

**Capacity decision.** The working estimate is 46 Living hours including the specification's three-hour reconciliation allowance, 25 shared engineering hours and 10 shared verification hours. The direct allocation is short by 11 hours even if all shared time is available. These are planning estimates. No timesheet or production readiness is implied.

## Evidence and scope

Reviewed the [root instructions](../../AGENTS.md), [D02 v2](../master/Kribwise_PRODUCT_REQUIREMENTS_v2.0.md) §§5–6 and 11–13, [Living specification](../master/Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md), [Community specification](../master/Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md), [D04 backlog](../master/Kribwise_MASTER_BACKLOG_v1.0.md), [V2 crosswalk](../master/strategy-v2/MASTER_BACKLOG.md), [technical audit](../audits/kribwise-technical-audit.md), [Living architecture notes](../architecture/kribwise-living.md), [CE-01](community-reconciliation.md) and [dependency matrix](../master/DEPENDENCY_MATRIX.md). The available architecture was the [V2 amendment](../master/strategy-v2/TECHNICAL_ARCHITECTURE.md) alongside [D03 v1](../master/Kribwise_TECHNICAL_ARCHITECTURE_v1.0.md). A standalone D03 v2 and the referenced ADR-009/010 were not available for confirmation. Recover them and the completed S1-01 findings before design sign-off. The existing S1-02 report leaves the disposable Supabase check open.

The December 18 audit predates substantial Living and group work. Current files take precedence for code inventory. File references below use app for apps/web/app, contracts for packages/contracts and SQL numbers for infra/migrations. “Reuse” means an inspected implementation exists. “Partial” means gaps remain against v2. “Missing” means no equivalent was located in the relevant paths. No row asserts deployment or actual database enforcement.

## Current journeys and reusable components

| Boundary | Inspected evidence | Reuse and limitations |
| --- | --- | --- |
| Account and profile | app/account-session.tsx, onboarding/profile.tsx, housing-profiles.tsx, SQL 030–034 and 071 | Auth state changes, getUser, per-account library and profile scope. cribwise_living.actor() derives auth.uid() and excludes anonymous sessions. Preserve guest comparisons. Never infer residence, landlord status or tenancy from saved search preferences. |
| Discovery and saved records | app/library.tsx scopes comparisons, house and tray records to user_id. app/compare/page.tsx separates sample selection. app/houses/house-feed.tsx and my-home/residence.tsx expose MoveIn and TenancyForm. | A selected published listing can seed a confirmed private home through create_cribwise_residence. Manual creation is independent. No complete immutable copy of a selected saved comparison into a home was evidenced. Preserve the source, preview copied fields and require confirmation. Exclude samples. |
| Workspace | app/my-home/page.tsx, workspace.tsx, profile/profile-overview.tsx, primary-links.tsx | /my-home is noindex and gated by NEXT_PUBLIC_LIVING_ENABLED. A signed-in user can select a household, create, join, export, close or delete. The selector falls back to the first home. Separate explicit active selection from archive browsing. No first-class /living route family found. |
| Design | app/my-home/living.css, app/site-frame.tsx, packages/design-tokens, ContextualHelp in expenses.tsx | Keep shared header, semantic card, copy, border and radius variables, blue #304FFE, ink #12121B, yellow #FFDA51, pink #FF79A8, green #219C70, Poppins and Inter. Preserve light, dark and system modes. |
| Cost and budget | contracts/living.ts livingPence, money.ts allocateContributions and convertPeriod, true-cost/core.ts, app/financial-planner.tsx, budget/budget-board.tsx | Reuse decimal parsing, integer arithmetic, projection and allocation helpers. Weekly search budgets and illustrative FlatDemo household figures do not establish a monthly residence budget or recorded spend. |
| Household | app/groups/groups-client.tsx, household-decision-panel.tsx, SQL 001, 004, 029, 035–036, 039 and 071–072 | Reuse private membership, invitation controls, group allocations and votes. Residence membership is independent. The example GroupBoard and its tab-local votes and chat are excluded. A contribution is a user record only. |
| Reminders | SQL 041–043, 074, 076, app/notifications/notification-centre.tsx, infra/workers/proactive-intelligence.mjs | Shared list/read RPCs already include My Home reminders. They are calculated when read. This does not establish schedule delivery, exact trigger times or versioned cancellation. |
| Later capabilities | app/my-home/post-move.tsx, SQL 073, 077–080, infra/review/living-release.sql as described in the Living notes, evaluation/expense-error.mjs | Preserve existing owner tools and entitlements. Keep document intake, automated analysis, private cost research and richer forecasting out of the basic launch dependency chain. Existing internal study permission is not permission to publish. |

## Proposed master backlog, traceability and implementation status update

Add the following as acceptance notes against existing work. LE references belong to the Living specification. They are not new sprint IDs. KW-2101–2118 are documented in the Living architecture notes. D04 v1 stops at PRD-62 and assigns no dedicated Living sprint. The listed sprints are related workstream dependencies from D02 §6, not invented owner assignments. Confirm the authoritative sprint and exact shared subtask before scheduling. “L” is direct Living time, “S” is shared engineering and “V” is release verification.

| Ref | Existing KW, PRD and sprint links | Proposed status and remaining work | Depends on | L | S | V |
| --- | --- | --- | --- | ---: | ---: | ---: |
| LE-01 | S1-01, S1-02, KW-101 partial, WS-07 | Inventory delivered. Baseline and architecture sign-off open. | S1-01 | 3 | 0 | 0 |
| LE-02 | KW-2101–2103, 2116, PRD-02, 65, 58, S1 KW-101–108 | Partial. Extend home access and optional profile fields. Confirm account isolation before inviting. | LE-01, identity | 6 | 2 | 0 |
| LE-03 | KW-2104, 2116–2117, PRD-16–17, 66, S4 KW-601–612 | Partial. Private dated expense CRUD, exact inputs, idempotency, versions and correction. | LE-02, money | 8 | 2 | 0 |
| LE-04 | KW-2103–2104, PRD-66, S4 KW-601–612 | Missing scoped monthly budgets. Separate recorded history, categories, coverage and variance. | LE-03 | 5 | 1 | 0 |
| LE-05 | KW-2105, PRD-66–67, S4 cost contracts | Partial. Reuse anchor logic. Add planned, skipped and confirmed occurrence lifecycle. | LE-03 | 6 | 0 | 0 |
| LE-06 | KW-2101, 2108, 2112, PRD-65, 67, S1 identity | Partial. Reuse date editor and move tasks. Check optional dates, order, completion and archive. | LE-02 | 3 | 0 | 0 |
| LE-07 | KW-2108, PRD-47, 67–68, S10 KW-1601–1618, CE-09 | Partial. Versioned schedules, timezone, cancellation and authorised dispatch. | LE-05, 06, shared delivery | 4 | 6 | 0 |
| LE-08 | KW-2106, PRD-22, 40–43, 70, S9 KW-1401–1416 | Partial. Shared proposal preview, exact split, dispute, revocation and stale responses. | LE-03, active membership | 2 | 9 | 0 |
| LE-09 | KW-2102–2103, PRD-63–65, 71–72, S5 KW-802, S11 KW-2003–2005 | Partial. Selected mode, private monthly dashboard, explicit area and approved links. | LE-04, 06, 07, shared links | 3 | 3 | 0 |
| LE-10 | KW-2116–2117, PRD-02, 58, S1 KW-101–108, S14 KW-2401–2424 | Partial. Extend role-sensitive exports, lifecycle, retention, ID isolation and access regression. | LE-02 through 09 | 4 | 2 | 0 |
| LE-11 | KW-2118 evaluation interface, PRD-57–59, S14 KW-2401–2424 | Open gate. Module fixes and independent release checks. | LE-10 | 2 | 0 | 10 |
| LE-12 | KW-2110, PRD-61, 74, S4 KW-601–612 | R2 partial. Immutable comparable snapshot and matched-category variance. | LE-04, True Cost | R2 | — | — |
| LE-13 | KW-2113, 2116–2117, PRD-24, 73, S5 KW-808, 901–912 | R2 partial. Separate redacted contribution preview, versioned permission and withdrawal. | LE-12, CE-08, 09 | R2 | — | — |
| LE-14 | KW-2113–2114, 2118, PRD-27, 61, 73–74, 80, S5 KW-904–907, 911, S15 KW-2301–2315 | R2 partial. Household suppression, recomputation and governed temporal evaluation. | LE-13 | R2 | — | — |

KW-2107 vault, KW-2109 utilities, KW-2111 maintenance and KW-2115 Living Plus remain existing related work. Protect compatibility without making them prerequisites for free personal expense recording. R2 work is excluded from the launch estimate.

## Database and service reconciliation

Retain the existing Next.js/Supabase monolith, @evolvaer package identifiers, cribwise_living and cribwise_living_research schemas, public RPC names and generated types. D02 §6.16 and the Living specification describe logical entities. Do not create parallel tables or HTTP wrappers solely to match a proposed name.

### Owner, residence and tenancy

- **071 and 076.** homes already holds an owner, listing link, name, GBP, required start, optional end and renewal, and closure state. members and invites support participation. list_cribwise_residences exposes the home name and active member nicknames to members, with tenancy dates restricted to the owner. A shared display name must never be treated as a private address. The current required start conflicts with a tenant who has not supplied a date. Never substitute today.
- **Missing or unproven.** Optional private address, unit linkage, explicit timezone confirmation, optional start, rent and period, recoverable deposit, private notes and expected-version edits. Prefer a minimal owner extension or owner-only projection. Do not put these fields on membership lists. Retain a private home even without any property link. Prove ownership of saved records in the transaction. The source comparison stays unchanged.
- **Lifecycle.** 076 closes a residence, removes invitations and detaches other accounts. That has broader consequences than hiding an old home from an active selector. Preserve the owner archive and explain loss of access before closure. Separate archive, leave, correction and permanent deletion. Owner account deletion cascades to homes in 071. Agree a policy for retained shared decisions, allocations and exports before rollout.

### Expenses, budgets and recurrence

- **072** stores fixed-amount series and materialises expenses by due date, unique per series/date. Dates derive from the original anchor, including short months. Allocations must sum to the bill. The owner's share can be accepted immediately. Contributions have a request ID unique within an allocation. The owner can stop a series under existing contribution protections. **075** projects household amounts and member-specific shares. The UI in expenses.tsx explicitly separates agreed, contributed and remaining amounts. A blank split assigns the item to the owner. None of these facts establishes a private actual-expense ledger.
- **Critical accounting gap.** In 078, evaluate_cribwise_home_cost requires month confirmation but sums series amounts by due date. cribwise_living_plus also groups scheduled amounts by due month. The post-move form asks the owner to confirm the month. These are insufficient to demonstrate occurrence-level recording. Historical scheduled rows, an accepted split and a paid contribution must never be automatically relabelled as incurred expenses. Keep legacy due views distinct. Use explicit user reconciliation of past items if offered.
- **Proposed owner contract.** Reuse existing series for planned obligations where compatible. Provide a separate owner-only record or strictly isolated equivalent with home, category, positive GBP pence, local incurred date, personal or whole-home scope, recorded or estimated status, optional occurrence link, idempotency key and version. Validate home and owner together. Support create, bounded month list with stable date/ID cursor, edit and deletion. Never accept totals or actor IDs from clients. Retain rent, energy, council tax, water, internet, transport, insurance, maintenance and other categories. Existing rent/utility/household labels need explicit mapping. Keep deposits outside operating totals. Defer refunds beyond corrections.
- **Monthly budgets.** No matching private home/month/scope budget persistence was found. Provide one limit per scope and month, with unambiguous uniqueness for a missing category if category budgets are added. Calculate totals from the selected home, month and scope. Return recorded count, total, categories, missing coverage, budget and variance. An absent budget is null. Empty means no records. Unknown expenditure is not zero.
- **Occurrence confirmation.** Existing series require a fixed amount and bounded end date. Validate any narrower launch choice against optional amount and end requirements. Enforce planned → recorded or skipped, unique template/date and at most one confirmed expense per occurrence. Lock and check expected revision, actual amount, date and owner. Commit the expense and link atomically. Replay returns the same result, conflicting reuse fails. Editing future dates must not rewrite recorded history. No payment, renewal, bank access or transfer occurs.

### Tenancy, checklist, notification and household contracts

- **077** entries and save_cribwise_home_entry support private move-in and move-out tasks with title, day and done state. Reuse post-move.tsx. Verify optional due dates, stable ordering, completion timestamp, conflict handling and archive restrictions. Keep 073 vault and any tenancy-document assistant separate from the basic experience. No new upload requirement.
- **074 and 076** derive tenancy reminders for owners 30 days before a date and unpaid or proposed share reminders for active assignees seven days before. They age out seven days afterwards. The financial preference category and configured timezone apply, with UTC fallback. Reads use list_cribwise_monitor_alerts and mark_cribwise_monitor_alert_read. The current model does not show an editable individual schedule with chosen time, lead, version and cancellation. A read-time window cannot promise timed delivery.
- **LE-07 with CE-09.** Reuse shared preference, delivery and retry infrastructure. Give each schedule an owner, source, local date/time, confirmed IANA zone, lead time, enabled state and version. Use a unique schedule/version/instant occurrence. Recheck current access, source, version, archive state, quiet hours and opt-out before dispatch and on read. Cancel old pending occurrences after edits, closure, removal or completion. Never depend on a browser timer. Use generic in-app text with authenticated detail. Do not copy addresses, dates or amounts into outbound previews. Publish minimal event references only when needed, transactionally, with bounded retries, dead-letter review and consumer deduplication. No separate Living inbox.
- **LE-08.** Existing residence allocations and S9 group votes are different relationships. Preview only description, amount, currency and selected shares. Use the existing private group as recipient. A proposal needs immutable version, status, creator, explicit member responses, dispute/cancellation and exact sum checks. Editing invalidates prior approvals. Check active membership on every read, response and delivery. Acceptance creates no payment or private ledger entry. No automatic sharing on invitation, household creation or property selection.

### Privacy and access matrix

| Actor | Allowed scope | Denials and required assurance |
| --- | --- | --- |
| Guest or anonymous session | Existing guest search, comparison and examples | No residence RPC, draft conversion, invitation contents or identifiers before sign-in |
| Personal record owner | Own homes, expenses, budgets, snapshots, dates, tasks and reminders | Reject cross-home attachment, foreign comparisons, forged owner, stale edits and archived writes |
| Residence manager | Existing shared bills and member allocations in that residence | Never read another member's personal expenses, budget, dates or snapshots. A manager cannot act as another payer. |
| Current residence member | Existing household name and roster, assigned bill total and own shares/contributions | No owner tenancy details, utility observation, journal, other shares or personal history. Never store an address in a shared label by default. |
| Private group participant | Explicit proposal snapshot and permitted response | No implied residence membership or private expense source. Revocation stops new reads, responses and delivery. Previously received copies cannot be recalled. |
| Community, partners, employer, support and workers | Only explicitly authorised projections or narrow operational actions | No routine ledger access. No amount, address or tenancy text in generic events, analytics or logs. No automatic AI, model training, research, public impact or affiliate use. |

Keep direct access revoked and RLS enabled. Check every security-definer grant, session identity, owner and foreign key in the same transaction. A client flag controls entry, never permission. Preserve safe error mapping for invalid input, unauthenticated callers, inaccessible records, conflicts, throttling and outages. Bound requests and pagination, validate timestamps, protect cookie-authenticated writes against CSRF, escape untrusted text and reject mass assignment. Account switching must discard cached and delayed responses. Inspect grants and generated database contracts after any separately approved additive change. Measure query plans before adding indexes.

**Export and deletion.** 080 export_cribwise_residence builds from membership-scoped reads and adds journal, history and choices for owners. Verify new private fields and reminder history in owner export and absence in other exports. Preview the exact deletion impact including cascade and shared records. Define account departure, archived access, deletion receipts, retention, backup expiry and restricted support audit with the responsible reviewer. Keep a UK privacy and processor review as an approval gate. No legal determination is made here.

### True Cost, Community and research dependencies

Preserve source comparison ID and version, calculation version, timestamp, scope, cost period, coverage, category totals and authorised evidence references at explicit copy. 078 can save prior GBP financial snapshots or a manual true-cost-v1 forecast. That is not proof of immutable category-level lineage for any selected comparison. Store a minimal source receipt at R1b for supported copies. Defer LE-12 analysis. Never manufacture a version or convert estimated rent into expenditure. If a comparable snapshot cannot be recovered, retain manual creation and decline unsupported comparisons.

LE-09 can link to /community/following and approved partner services using an explicitly selected area only. Reuse CE-03 and KW-2003–2005 eligibility. Do not geocode or publish the private address, enrol users automatically, or offer impact credit for recording expenses. CE-09 owns the common notification interface. CE-08 purpose controls are a dependency for future publication only. A user must retain full basic Living without contributions.

079 supports internal study permission, pilot feedback and withdrawal on selected changes. The existing reviewed release in infra/review/living-release.sql uses thresholded frozen summaries. The [operating notes](../architecture/kribwise-living.md) say previous summaries remain after withdrawal. **That is incompatible with assuming reversible V2 projections.** Require a separate purpose, redacted preview, reviewer, versioned receipt, revocation lineage and summary invalidation before LE-13/14. Count distinct households, not simply rows or owners. The proposed minimum ten is provisional. Also suppress dominant contributors and overlapping differencing queries. Distinguish historical frozen reports in the retention review. Use temporal holdouts, comparable categories and scope for MAE and interval coverage. Do not claim improvement without evaluation.

## Capacity reconciliation and minimum R1b

The direct estimate is bottom-up by row above. The 35-hour specification timebox assumes 3 reconciliation, 5 home, 10 ledger and budget, 6 recurrence and checklist, 4 reminders, 4 dashboard and 3 module verification. The estimate separates export/privacy work and group integration which that split obscures.

| Direct cluster | Timebox | Estimate | Reason |
| --- | ---: | ---: | --- |
| LE-01 planning allowance | 3 | 3 | Exclude from forward build costs once accepted |
| LE-02 | 5 | 6 | Optional dates and owner boundary |
| LE-03/04 | 10 | 13 | Separate private ledger and monthly budget |
| LE-05/06 | 6 | 9 | Atomic confirmation, skip and calendar tests |
| LE-07 | 4 | 4 | Living adapter only |
| LE-08 | 0 | 2 | Living share preview and handoff |
| LE-09 | 4 | 3 | Extend existing workspace |
| LE-10/11 | 3 | 6 | Export, correction, deletion and module regression |
| Total | 35 | 46 | 11 hours over |

The next table uses D02 §12 pools and the CE-01 proposal. Balances are arithmetic headroom before other work, **not confirmed spare hours**. LE-07 excludes building the infrastructure already allocated to CE-09. LE-08 counts the S9 proposal work once. Do not also book it against another household implementation estimate.

| Pool | Plan | CE-01 call | Living call | Balance before other work |
| --- | ---: | ---: | ---: | ---: |
| Foundations | 45 | 8 | 4 | 33 |
| True Cost | 40 | 0 | 3 | 37 |
| Navigation | 15 | 2 | 3 | 10 |
| Monitoring and notifications | 30 | 7 | 6 | 17 |
| Households and impact | 25 | 8 | 9 | 8 |
| Shared verification | 50 | 12 | 10 | 28 |

The Living footprint is 81 hours including LE-01, or 78 forward after its planning allowance. If 35 direct hours are protected including reconciliation, 32 remain for 43 direct implementation hours. At 25% more integration effort on 68 forward engineering hours, allow another 17 hours. The 10 release verification hours cover cross-account and lifecycle checks (4), reminder concurrency and recovery (3), accessibility and browser regression (3). Core work includes ordinary developer tests. R2, staffing, privacy advice and external services are excluded.

Across the 455-hour programme, the CE-01 and LE-01 direct estimates together require 96 hours against 80 allocated. Find 16 hours by reallocation or additional capacity if both estimates stand. Do not add these estimates to the previous full-P0 scenario without replacing overlapping line items. Retain 65 research, 50 verification and 40 contingency hours until explicitly reallocated. No credible 35-hour commitment exists yet. Re-estimate after LE-02 confirms whether current ownership and lifecycle can safely support private records.

**Smallest safe proposal.** Keep /my-home as the canonical destination and expose Living through existing navigation. Use anchored sections or compatible aliases for proposed /living paths. One responsive dashboard, multiple selectable homes, optional manual tenancy dates, private GBP entry, one monthly budget per scope, recent history, one monthly recurring template flow with confirm/skip, in-app reminders, editable move tasks, one previewed group proposal flow and explicit Community/offer links. Preserve current shared weekly/yearly schedules without adding new private frequencies initially. Keep owner export, correction, archive and deletion. Basic features remain free. Defer per-category limits, new email or push delivery, new document intake, predictive tools, R2 sharing and research. No bank connections, automated payments or debt collection. If capacity cannot cover the minimum, keep the pilot restricted or move the date. Never cut access controls, cancellation, exact accounting or consent.

## Proposed dependency matrix and next task

1. Confirm S1-01 findings, the applicable architecture and outstanding S1-02 Supabase evidence. LE-02 is the first implementation boundary. Verify existing owner grants and selector behaviour before changing schema.
2. LE-03 depends on S4 amount and calendar contracts. LE-04 and LE-05 follow LE-03. LE-06 requires LE-02 only. LE-07 needs both LE-05 and LE-06 plus the common CE-09 interface. LE-08 uses LE-03 and S9 membership independently.
3. LE-09 combines LE-04/06/07 and approved shared links. LE-10 verifies all LE-02–09 boundaries. LE-11 gates public R1b. Keep changes additive and independently reversible. Rehearse flag rollback, suppress pending deliveries and preserve compatible reads and owner exports. Never delete historical ledger data to roll back.
4. LE-12 follows LE-04 and frozen True Cost provenance. LE-13 follows LE-12 and Community permission review. LE-14 follows LE-13 and approved data governance. No dependency on these later experiments for personal ledger access.

**NEXT_TASK proposal, awaiting approval:** LE-02 under KW-2101–2103 and KW-2116. First reproduce owner, member, outsider and archived-home access using a separately approved disposable database. Confirm optional dates, private address scope and compatibility with current /my-home, listing conversion and exports. Propose only evidenced gaps. Do not begin LE-03 automatically.

## Acceptance and regression evidence required

| Area | Required check before sign-off |
| --- | --- |
| LE-02, 09 | Create without a search, select two homes, switch accounts during a pending request and confirm no stale data. Copy a supported comparison explicitly, preserve the source and never create an actual from it. Disable flags and verify guest comparison, library, profile, groups and existing deep links still work. |
| LE-03, 04 | £500 + £85 + £75 + £25 + £64 + £30 = £779. £800 limit leaves £21. An unconfirmed £85 template changes neither total. Water stays unknown. No rows means no recorded expenses, missing budget returns null. Exclude estimates and deposits. Test over-budget negative variance, edit, deletion, personal versus whole-home, mixed currency, invalid dates, excess precision, nonfinite values, overflow and local month boundaries. Weekly £150 × 52 ÷ 12 = £650 is a projection only. |
| LE-05, 06 | January 31 → February 28 or 29 → March 31. Concurrent confirm and replay create exactly one linked expense. Skip, edit, cancel and archive preserve past records. Checklist edits and completion survive reload. No statutory dates inferred. |
| LE-07 | Confirm Europe/London explicitly. For a missing local time choose the first valid minute, for a repeated time the earlier occurrence. Exercise quiet hours, duplicate delivery, stale versions, cancellation immediately before dispatch, closed home, revoked member, crash recovery and bounded dead-letter handling. One authorised item without a browser timer. |
| LE-08 | Split £100 into £33.34, £33.33 and £33.33 using stable largest remainder. Test acceptance, dispute, proposal revision, stale votes, concurrent edits and removal mid-request. No group access to the private ledger. |
| LE-10 | Direct database and RPC tests for unauthenticated, anonymous-session, unrelated, owner, joined, removed and staff actors. Check guessed IDs, foreign keys, hidden fields, download/export, deletion cascades, archive, rate limits, replay and logs. No private analytics payloads. |
| LE-11 | Test light/dark and 320/375/768/1280 widths, keyboard and screen reader labels, focus, non-colour status, loading, unavailable, empty and archived states. Offline failure never reports success. Verify comparison, household, community and notification regressions. |
| LE-12–14 | Matched £820 estimate and £859 recorded yields £39 higher, 4.76% rounded. Refuse mismatched coverage and undefined percentage with zero baseline. Test no consent, live withdrawal, dependent recomputation, sparse cells and overlapping queries. |

## Actual verification and limitations

Inspected the files above, current branch, commit and working tree using read-only Git and shell queries. Reviewed infra/tests/living.mjs and infra/tests/post-move.mjs as existing database test definitions for KW-2101–2118. They were not run. Executed the following targeted Vitest selection with installed dependencies, with verbose output summarised by file using awk and shell pipefail.

```sh
npm test -- tests/components/my-home.test.tsx tests/components/financial-planner.test.tsx tests/components/demo-isolation.test.tsx tests/integration/household.test.ts tests/unit/financial-domain.test.ts tests/unit/household-decision.test.ts tests/unit/comparison-scenarios.test.ts tests/unit/true-cost --reporter=verbose
```

Exit 0. **92 tests passed across 17 files** in 1.34 seconds. Counts were My Home 4, financial planner 2, demo isolation 5, household integration 1, financial domain 27, household decision 8, comparison scenarios 3 and True Cost 42. The four My Home cases mock account and RPCs and cover listing conversion, monthly pence submission, member controls and input validation. The household integration case exercises annual calculation and splitting. Node emitted 17 localStorage warnings. No browser storage, live auth, RLS, migration, production build, timed worker delivery, load or accessibility result is claimed. The acceptance cases above remain proposed tests except where separately demonstrated.

**Approvals required:** confirm D03 and sprint ownership, direct and shared capacity, monthly-only personal recurrence and budget scope, home and group visibility, legacy due-record classification, snapshot source/version, archive and owner-deletion effects, retention, reminder timezone and channels, privacy review and future household suppression rules. The 30% post-move retention figure is a pilot hypothesis. Measure meaningful voluntary use separately from passive opens, seeded data and rewards.

Only this report was added. The backlog, status, dependency and next-task entries above are proposals. No application, database, dependency, branding or deployment changes. Removing the report reverses the documentation change. Stop for approval.
