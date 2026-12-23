# Kribwise Living — Engineering Specification v2.0

23 December 2026 | Proposed baseline | WS-07 | R1b public launch

## 1. Purpose and traceability
Living provides recurring housing utility independently of property search or rewards. This specification extends PRD-63, 65–68, 70–74 and 80, and ADR-009/010 in Technical Architecture v2.0. Preserve existing KW identifiers and reconcile LE references below rather than creating duplicate backlog items. England-first pilot, GBP, existing Next.js/Supabase monolith and blue #304FFE, charcoal #12121B, yellow #FFDA51 design. Preserve light mode, guest comparison, existing library and groups. No live repository verification has occurred.

## 2. Release scope
R1b: private home profile, manually recorded expenses, monthly budget and history, recurring bill templates, user-defined tenancy dates and reminders, basic household expense proposals, moving checklist, followed-area and curated-offer links. Reuse shared notification, household and community services. R2: voluntary redacted expense observations and comparable estimated-versus-actual analysis. R4: bank connections, automated document analysis, predictive budgeting and cashback, subject to separate approval. No payments, debt collection, legal advice engine or bank credential storage at launch.

## 3. Journeys and screens
- Existing tenant: create private home with nickname, optional address and start date; enter expenses; set budget and reminder. No property search required.
- Searcher: explicitly copy selected comparison into a new home; retain immutable estimate version and source; confirm dates and costs; never silently convert estimate into actual expense.
- Mover: checklist with editable tasks, target dates and completion; archive old home without deleting history. Multiple homes supported, explicit active home selector.
- Housemate: propose a shared bill and allocations; preview fields shared; members accept or dispute; private ledger remains inaccessible. No transfer of funds.
- Contributor: separately preview redacted cost observation and opt in; decline without losing Living functionality.

Routes: /living, /living/home, /living/expenses, /living/tenancy, /living/move; reuse /groups, /notifications, /living/offers and /profile/impact. Route naming subject to reconciliation. Dashboard: selected home, month, recorded expenditure, budget variance, due reminders, quick add, recent expenses, community and offer links. Empty state says no expenses recorded, not zero cost of living. Provide loading, failure, offline-unsaved, empty and archived states. Accessible labels, keyboard navigation, responsive tables/cards, non-colour status cues, light/dark theme.

## 4. Logical schema
All IDs UUID, timestamps UTC, owner derived from authenticated session; existing cribwise_ prefix retained. Use additive migrations, indexes and RLS. Exact SQL after audit.

| Entity | Key fields and invariants |
|---|---|
| home_profiles | id, owner_id, nickname, optional property/unit ref, private address, timezone, state active/archived, version; no public address projection |
| tenancies | id, home_id, start/end dates optional, rent amount/period, deposit optional, notes, version; user-entered, no inferred legal deadline |
| expenses | id, home_id, category, amount_minor bigint, currency GBP, incurred_on date, scope personal/whole_home, status recorded/estimated, optional recurring_occurrence_id, version; positive amount, bounded safe integer |
| budgets | home_id, month date first day, category optional, limit_minor, scope; unique home/month/category/scope including null handling |
| recurring_templates | home_id, category, amount_minor optional, frequency, anchor_date, end_date optional, active, version; template not a payment |
| recurring_occurrences | template_id, due_date, status planned/recorded/skipped; unique template/date; linked expense only on confirmation |
| reminder_schedules | owner_id, home_id, source_type/id optional, local_date/time, IANA timezone, lead time, enabled, version |
| reminder_occurrences | schedule_id, schedule_version, scheduled_at, status; unique schedule/version/time |
| moving_tasks | home_id or journey_id, title, due_on optional, completed_at, sort_order, version |
| group_expense_proposals | existing group ref, creator, amount_minor, currency, description, version, status proposed/accepted/disputed/cancelled |
| group_expense_allocations | proposal/version/member, share_minor, response; exact sum equals proposal total |
| estimate_snapshots | home_id, source comparison version, period, scope, category totals, evidence refs; immutable |
| contribution_permissions | owner, observation ref, purpose, policy version, granted/withdrawn time; separate from private records |

Foreign keys must prevent cross-owner home attachment, with RLS and transactional checks. Index expenses(home_id, incurred_on, id), reminders(enabled, scheduled_at via occurrence), and group membership/proposal. Do not cascade-delete shared records without approved lifecycle policy. Archive is distinct from deletion. Define export, deletion and backup retention before release.

## 5. Financial contracts
Use integer minor units, checked arithmetic and explicit currency, scope, date and status. Parse decimal strings without binary floating point; reject excess precision, NaN, negative and out-of-range values. Refunds are explicit linked adjustment records if supported; otherwise defer and allow correction. Recorded means user-entered, not independently verified payment. Recurring templates and estimated amounts never enter recorded totals automatically. Monthly totals use incurred_on local calendar date and one selected home/scope; no mixing whole-home and personal amounts. Budget variance = limit minus recorded total; absent budget is null. Categories: rent, energy, council tax, water, internet, transport, insurance, maintenance, other. Deposit separately classified as recoverable cash outlay, not ordinary monthly expenditure. Annualised figures labelled projections, not actual annual spending.

Example: rent £500, energy £85, council tax £75, internet £25, travel £64, other £30 = £779. Budget £800 leaves £21. An unconfirmed £85 recurring energy template does not add another £85. A missing water amount remains unknown. Weekly rent £150 annualised monthly equivalent £650 (52/12), not a dated monthly payment.

Household allocations: £100 / 3 = £33.34, £33.33, £33.33 using deterministic largest remainder and stable member ordering; user preview and explicit acceptance. Never infer legal liability from a proposed allocation. Edits create a new proposal version and invalidate prior acceptances. Membership checked at every read/write; revocation stops future access and notifications, not copies already received.

## 6. Recurrence and reminders
Monthly anchor day 31 clamps to last day of shorter months and returns to 31 when available. Use local calendar arithmetic, not fixed 30-day milliseconds. Explicit timezone, default Europe/London only after user confirmation. Resolve nonexistent DST times by moving forward to first valid local time; ambiguous times use earlier offset, document and test. Date-only reminders default to a user-visible local time. User-entered tenancy dates are not statutory deadlines. Schedule edits/cancellation invalidate pending occurrences; worker rechecks current version and access before dispatch. Quiet hours defer nonurgent notifications; no browser timer dependency. In-app first; optional email only through shared notification service. At-least-once processing with idempotency, bounded retry, dead-letter review and no promise of exact delivery time. No automatic payment or renewal.

## 7. API contracts
Proposed endpoints; reuse server actions where appropriate. Authenticated, schema-validated, owner-scoped, bounded pagination, safe errors, optimistic version checks, idempotency on create/confirm. Never trust client owner_id or computed totals.

| Method/path | Request / result |
|---|---|
| GET/POST /api/living/homes | list own homes / nickname, optional address and timezone; return id/version |
| PATCH/DELETE /api/living/homes/:id | expectedVersion, editable fields / explicit deletion workflow |
| GET/POST /api/living/homes/:id/expenses | month, scope, cursor / category, amountMinor, currency, incurredOn, status, scope |
| PATCH/DELETE /api/living/expenses/:id | expectedVersion; recompute summaries |
| GET /api/living/homes/:id/summary | month/scope; recorded total, category totals, count, budget, variance, missing coverage |
| PUT /api/living/homes/:id/budget | month, scope, limitMinor, expectedVersion |
| POST /api/living/recurring/:id/confirm | occurrenceId, actual amount/date, idempotency key; atomic expense creation |
| GET/POST /api/living/reminders | schedule list/create; local date/time, timezone, lead time |
| PATCH/DELETE /api/living/reminders/:id | versioned update/cancel |
| GET/PUT /api/living/homes/:id/tenancy | owner-only read/upsert with version |
| POST /api/groups/:id/expense-proposals | amount, allocations, explicit share preview |
| POST /api/groups/:id/expense-proposals/:id/respond | proposal version, accept/dispute |

Return 400 invalid input, 401 unauthenticated, 404 inaccessible resource to avoid enumeration, 409 stale version or idempotency conflict, 429 rate limited. No raw database errors. Response money uses safe bounded integer contract or decimal-string minor units consistently across clients.

## 8. Events and integration
Transactional outbox where side effects needed: expense.recorded/updated/deleted, budget.changed, reminder.changed/due, tenancy.changed, home.archived, group.expense.proposed/responded, group.membership.revoked, observation.permission.withdrawn. Event envelope id/type/version/occurredAt/entityId/actorId/origin; no address, expense amounts or tenancy text in generic analytics or logs. Consumers reauthorise and load minimal current state. Deduplicate by event/consumer. Demo/test origins never generate production rewards, impact or intelligence. Shared notification service handles preference, quiet hours, delivery and unsubscribe. Living links to Community and offers via explicitly selected area, not public disclosure of address.

## 9. Intelligence and research (R2)
Compare immutable estimate with recorded actuals only when category, scope, period and coverage align. Show variance and missing categories; do not compare incomplete actuals as full cost. Example matched categories £820 estimate vs £859 actual = £39 higher (4.76%). No causal claim without evidence. Use deterministic calculation; optional AI explains supplied facts only. Contribution preview removes exact address, account identifiers, free-text identifiers and unnecessary dates; explicit separate permission, moderation and eligibility. Aggregate only approved observations with documented sample threshold (provisional minimum 10 distinct households, review reidentification and dominance), broad geography, period and category; suppress sparse cells and overlapping queries that enable inference. Withdrawal invalidates dependent summaries and triggers recomputation. No private expense data sent to AI or partners by default. Research measures MAE and interval coverage on consented comparable outcomes with temporal holdout; no claim of improved accuracy before evaluation.

## 10. Security and privacy
Owner-only RLS on private records; separate group tables with current membership policies. No service role in browser. Validate foreign ownership and membership in transactions; protect against IDOR, CSRF where relevant, mass assignment, stored XSS, unbounded requests, replay and stale updates. No exact addresses in notifications or analytics. Export own records; deletion workflow covers reminders, derived data, contributions and retention obligations. Audit administrative access; no routine support access to private ledgers. Document UK GDPR lawful basis, purpose limitation, retention and processor arrangements before launch; separate optional intelligence contribution from service operation. No financial screening or employer access. No tenancy document upload in MVP; later private storage and malware checks required.

## 11. Acceptance and regression tests
- A second account cannot read/write another home, expense, budget, tenancy, reminder or snapshot, including guessed IDs and direct database calls.
- £779 fixture exact; £800 budget leaves £21; edits/deletes recalculate; empty month distinct from known zero; estimates and deposits excluded from recorded operating totals.
- Reject mixed scope/currency, invalid dates, overflow and excessive precision; month boundary and leap-year fixtures.
- Monthly 31st recurrence clamps and restores; DST spring/fall tests; duplicate worker delivery and concurrent confirmation produce one expense/notification.
- Cancel/edit reminder before delivery suppresses obsolete occurrence; worker retry bounded; revoked group member cannot read or receive new data.
- £100 split exact; stale proposal response rejected; private ledger not visible to group.
- Search-to-home copy explicit; original comparison preserved; archive retains history; deletion preview accurate.
- No consent means no intelligence event; withdrawal invalidates derived summaries; sparse aggregate suppressed; no private data in logs.
- Keyboard, screen reader labels, 320/375/768/1280 layouts, light/dark, empty/loading/error states; existing comparison/group/guest regression tests.

## 12. Modular implementation backlog
LE identifiers are specification references, not replacements for KW tasks. Every task requires actual test evidence and review before next task.

| ID | Scope | Dependency | Gate |
|---|---|---|---|
| LE-01 | Read-only reconciliation and estimates | S1-01 | R0 |
| LE-02 | Private home schema, RLS and profile UI | LE-01, identity | R1b |
| LE-03 | Money/date contracts and expense CRUD | LE-02, cost contracts | R1b |
| LE-04 | Monthly summaries and budgets | LE-03 | R1b |
| LE-05 | Recurring templates and confirmation | LE-03 | R1b |
| LE-06 | Tenancy dates and moving checklist | LE-02 | R1b |
| LE-07 | Reminder integration and cancellation | LE-05/06, shared notifications | R1b |
| LE-08 | Shared expense proposals and allocation | LE-03, household membership | R1b |
| LE-09 | Living dashboard and navigation | LE-04/06/07, shared links | R1b |
| LE-10 | Export/deletion and access tests | LE-02–09 | R1b |
| LE-11 | Accessibility/regression and release gate | LE-10 | R1b |
| LE-12 | Estimate snapshot and actual variance | LE-04, cost engine | R2 |
| LE-13 | Voluntary cost observations | LE-12, community evidence | R2 |
| LE-14 | Aggregation and research evaluation | LE-13 | R2 |

## 13. Capacity and release decisions
35h is the existing Living capacity allocation, not a validated estimate. Proposed timebox: reconciliation 3h, home 5h, expenses/budget 10h, recurring/tenancy/checklist 6h, reminder integration 4h, dashboard 4h, module verification 3h. Household work uses shared 25h allocation, notification infrastructure shared 30h, release tests shared 50h; do not double count. This is aggressive and assumes reusable components and shared services. If infeasible, simplify UI and recurrence options, seek approved extra capacity or delay public launch; do not bypass RLS, cancellation or core retention gates. No provider pricing or live performance verified.

## 14. Codex task prompt — LE-01
Read AGENTS.md, PRD v2.0, architecture v2.0, Community and Living specs and existing backlog. Inspect current branch/commit, routes, migrations, RLS, auth, library, groups, cost logic, design and tests. Map LE-01–14 to existing KW/sprint IDs and PRD requirements; identify reusable components and missing services. Produce docs/specifications/living-reconciliation.md with evidence paths/symbols, actual verification, dependency order, bottom-up estimates, smallest safe launch slice, privacy risks and decisions. Propose traceability and next-task updates. Do not modify application behaviour, install dependencies, apply migrations, call external providers or deploy. Stop for approval.

For each later approved LE task: read reconciled task and dependencies; implement only its scope with additive migrations and feature flag where needed; add unit/RLS/browser tests as applicable; run available checks; report files, actual results, unverified risks, migration/rollback notes and next dependency. Do not claim tests passed without execution.

## 15. Pilot evaluation
Measure distinct residents with meaningful expense recording, budget review, reminder management, household decisions or helpful contributions; exclude passive opens, demos, bots and duplicate events. Track 30-day post-move retention, repeat use without rewards, reminder reliability, expense entry completion and privacy complaints. Proposed post-move retention target 30%, not a benchmark. Interview existing tenants as well as searchers. Basic Living and impact remain free; premium forecasts are later experiments. No live code changes or tests performed for this specification.
