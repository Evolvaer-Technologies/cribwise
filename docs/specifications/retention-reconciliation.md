# RI-01 · Retention infrastructure reconciliation

23 December 2026 · WS-08 · R0 review · main at 8bfefde

**Release decision proposed for approval** — Hold the full R1b gate. No approved recurring listing source was identified. The existing queue, preferences and inbox reduce engineering work, but timed Living delivery and authorised property refresh still need end-to-end proof. Budget **46 hours for the core work including reconciliation plus 12 shared UX and validation hours**. Keep automated checks disabled until source approval.

## Review basis

Reviewed [AGENTS](../../AGENTS.md), [PRD v2](../master/Kribwise_PRODUCT_REQUIREMENTS_v2.0.md), the [v2 architecture amendment](../master/strategy-v2/TECHNICAL_ARCHITECTURE.md) with [D03 v1](../master/Kribwise_TECHNICAL_ARCHITECTURE_v1.0.md), [Community](../master/Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md), [Living](../master/Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md), [Rewards](../master/Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md), [Retention](../master/Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md), [D04](../master/Kribwise_MASTER_BACKLOG_v1.0.md), [v2 backlog](../master/strategy-v2/MASTER_BACKLOG.md), [matrix](../master/DEPENDENCY_MATRIX.md), [technical audit](../audits/kribwise-technical-audit.md) and [foundation report](../audits/S1-02.md). A standalone D03 v2 was not located. Confirm the controlling revision and S1-01 sign-off before assigning delivery work.

Initial git status showed no tracked modifications. Untracked local inputs included AGENTS.md, S1-02, the master v2 specifications, matrix, MVP scope, strategy-v2 and three earlier reconciliation reports. They are outside the commit baseline. This proposal changes only this report.

## Evidence and proposed implementation status

The audit's earlier missing-notifications assessment needs updating. Paths below are relative to the repository, with SQL numbers under infra/migrations. Presence in source establishes a reuse candidate only.

| Area | Repository evidence | Status and remaining proof |
|---|---|---|
| Events and workers | 008_enrichment_jobs.sql claims with SKIP LOCKED, 30-second lease tokens, bounded exponential retry and expired lease recovery. 041–042, packages/contracts/proactive-event.ts and infra/workers/proactive-intelligence.mjs support kw1601.1 and kw1607.1, source triggers and profile processing. | Partial. Preserve both versions. Verify stale settlement rejection, consumer allowlists and replay under the actual worker role. No recurring property poller or general Living due-time runner identified. |
| Hosting and CI | infra/workers/enrichment.mjs, schedule-*.sql maintenance scripts, [production infrastructure](../deployment/production-infrastructure.md) and .github/workflows/database.yml cover polling patterns, role separation, database tests, recovery and queue measurement. | Runner functions and CI do not prove a continuously scheduled deployment. Confirm host, cadence, credentials, alarms and restart owner. Check grants through 102 since the deployment guide references 098. |
| Watches | 041 capture_offer_change and capture_listing_change react to database writes, including inserts and validity changes. Alerts have subscription/event uniqueness. 042 adds profile matching. | Partial. A changed validity timestamp cannot prove removal. No web caller of create_cribwise_monitor_subscription found. Verify stable offer binding, watch creation from saved items, comparable history, baseline suppression and overlapping subscription deduplication. |
| Imports | apps/web/app/api/extract/route.ts calls fetchListingHtml. apps/web/lib/server/listing-destination.ts, safe-listing-fetch.ts and import-limit.ts constrain destinations, pin resolved addresses, revalidate redirects, bound requests and enforce quotas. | Reuse safeguards. A user-triggered import supplies no recurring permission. Require a separately approved server adapter and provider limits. |
| Inbox and preferences | apps/web/app/notifications/notification-centre.tsx calls list_cribwise_monitor_alerts with limit 100, preference and subscription RPCs. Existing /notifications and /notifications/unsubscribe, 043 and [operations notes](../../infra/proactive-intelligence.md) support read state, pausing, removal, categories, timezone, quiet hours and digest settings. | Partial. Prove cross-source cursor paging, bounded read-all, accurate unread count, accessible bell, safe previews and in-app quiet hours. Email deferral alone cannot prove in-app policy. |
| Community and groups | 013 spaces, 016 permissions, 018 kw_community.notifications with RLS, read handling and impact, packages/client/community.ts, apps/web/app/groups/groups-client.tsx and 041 group membership checks. | Separate Community read path. Bind CE-09 to shared delivery. Group comparison visibility covers only part of group activity. Prove unfollow, moderation, removal and membership changes across every read and queue path. |
| Living | 074_living_reminders.sql unions monitoring alerts with owner dates and outstanding allocations for active members. It uses timezone, financial category, 30/7-day leads and a seven-day trailing window. Reads are per account. Tables have RLS and revoked direct grants. | Calculated on inbox query. No durable occurrence is demonstrated. The summary includes a due date and the category couples reminders to financial alerts. Keep details behind authorised My Home access and prevent duplicate legacy and scheduled rows. |
| Other channels | 043 materializes due email deliveries. runNotificationEmailBatch takes an injected sender. 101_mobile_push.sql and infra/workers/mobile-push.mjs provide later push paths. | No live provider or release approval verified. Preserve routes and existing behaviour. Keep new retention traffic in-app only. |

## Proposed master backlog and traceability amendment

D04 lists PRD-47 under S10 P2/R4. Adopt v2 P0/R1b for basic authorised monitoring and PRD-69 history. Keep advanced changes deferred. Use the existing **S10 KW-1601–1618** range for every S10 entry below. The contracts evidence KW-1601 and KW-1607 versions. No authoritative per-ticket split for the full range was found. RI IDs annotate existing work and carry no new sprint assignments.

| RI | PRD | Existing anchors | Dependency and deliverable | Planning hours |
|---|---|---|---|---:|
| RI-01 | 47, 67–69 | S1-01, S1-02 · S1 KW-101–108 | Local review complete, global sign-off pending | 3 |
| RI-02 | 47, 68 | S10, S1 KW-101–108 | Identity and RLS → event, occurrence and delivery keys | 4 |
| RI-03 | 47, 68 | S10, S14 KW-2401–2410 | RI-02 → runner, leases, replay, budgets and alarms | 5 |
| RI-04 | 68 | S10, S5 KW-810 | RI-02 → preferences, safe projections and read state | 5 |
| RI-05 | 67, 68 | S10, KW-2108 | RI-03/04 and LE-05/06 → LE-07 due, edit and cancellation | 8 |
| RI-06 | 47, 69 | S10, KW-501 provider review, PRD-04/06/16 identity | Stable offer and rights → approved watch contract | 3 |
| RI-07 | 47, 69 | S10 | RI-03/06 → one approved feed, checks, history and change alerts | 9 |
| RI-08 | 64, 68, 70 | S10, S5 KW-802/806–810, S9 KW-1401–1416 | RI-04, CE-09 and group access → answer, followed area and shared activity | 5 |
| RI-09 | 28, 71, 72 | S10, S5 KW-810, S11 KW-2001–2005/2010–2011 | RI-04, CE-10 and approved offers → impact and consented offer adapters | 4 |
| RI-10 | 68 | S10 | RI-04 → accessible centre and authorised links | 4 |
| RI-11 | 68, 62 | S10, S15 KW-2301–2303 | RI-04, provider and compliance review → optional digest | deferred |
| RI-12 | 79, 59, 62 | S15 KW-2301–2309/2315, S10 | Eligible consented events and RG-12 → experiments | R2 |
| RI-13 | 47, 64, 67–72 | S10, S13 KW-2218, S14 KW-2411–2424 | All enabled launch paths → isolation, recovery and accessibility | 8 |

**Capacity.** Against the specification's 3 + 7 + 5 + 5 + 7 + 3 hours, allow 3 reconciliation, 9 jobs/events, 5 preferences, 8 reminders, 12 monitoring and 9 integrations. Core gap **16 hours**. RI-10 and RI-13 additionally need 4 UX and 8 QA hours confirmed from shared capacity. Total 58 including the 3-hour planning allowance for RI-01, 55 forward. These are estimates, not timesheets. Assuming a documented structured feed and existing domain producers, allow another 4–8 hours for optional email and 6–10 for experiments later. Excludes licence negotiation, host procurement, new parsers and missing domain features. If shared time is unavailable, the gap against 30 alone is 28 hours.

## Proposed dependency matrix and ownership

1. Confirm S1-01 and S1-02 access evidence. RI-02 owns the common contract. Start RI-06 rights review in parallel. RI-03 owns due work, retries and budgets. RI-04 owns preferences, recipient projections and read state.
2. CE-09 owns Community source eligibility, version and withdrawal events after CE-02. RI-08 consumes them through the same queue. Federate 018 reads or migrate with a source key and parity test. Never emit two items. CE-10 owns measured impact. RG-03 may consume independently authorised facts later. A delivered notification never earns points.
3. LE-07 owns date/template changes and cancellation under KW-2108. RI-05 owns time calculation, occurrence storage and delivery. Retain 074 compatibility until parity. Keep expense details in Living. Reconcile the 45-hour Community and 35-hour Living estimates by charging each adapter once. No second scheduler, inbox or separate sprint inferred for KW-2108.
4. RI-07 waits for provider proof and RI-03. Integrate RI-08/09 with RI-10, then RI-13. Use existing RPCs where possible. Apply additive schema changes only after a gap review. Keep existing routes, tokens, guest comparisons and cribwise_ and kw_community identifiers.

## Monitoring rights and failure semantics

**Approved external recurring sources identified — none.** The [provider register](../architecture/provider-licensing-register.md) records no approved KW-501 external providers. Synthetic aliases are test-only and development EPC review grants no listing rights. No separate recurring listing agreement was located. Existing first-party database changes can support authorised internal alerts subject to provenance and audience checks. Manual updates must read as manual. Neither establishes an external refresh service.

Before enabling one source, record owner, approval reference, terms version, territory, stable source/offer ID, automated access method, cadence, permitted fields, storage, historical comparison, alert display and redistribution rights, credit, retention/deletion deadlines, review date and cost ceiling. Enforce the approved adapter server-side. Stop on changed terms, blocks or exhausted budget. No access bypass or fallback to arbitrary URLs.

- Proposed daily pilot with configurable three active watches per user. Check entitlement and quota atomically, enforce unique active owner/offer/source, pause on expiry. Share checks only across identical permitted offer, source and access scopes. Reauthorise each subscriber separately. Never infer a whole building's availability.
- Bound body, redirects, DNS, total deadline, parallelism and daily/monthly spend. At 100 users × 3 watches × 30 days, plan for up to 9,000 scheduled checks before sharing or retries. Obtain a real quote and reserve retry headroom.
- Persist checked and observed times, last attempt separately from last success, outcome, evidence version, integer amount, currency, period, scope, included bills and explicit availability. Baseline silently. Compare only equivalent confirmed records. Hold suspicious changes for review. Unknown price stays unknown.
- Separate provider outcomes from property state. Timeout, 404, throttling, parse failure, expiration or blocked access marks the watch stale or unknown with last success visible. Never announce removal. Only authoritative explicit unavailability can change availability. Recovery compares against the last comparable success. Show history since watch start only within rights.

## Delivery, scheduling and privacy requirements

- Commit domain change and minimal outbox reference together. Server assigns event ID, type, version, source aggregate/version, trusted origin and occurrence time. Deny absent or non-production origin, seeds, demos and test actors at producer and consumer. Deduplicate by source transition, then recipient/event/category and delivery/channel. A fresh retry UUID cannot bypass semantic uniqueness.
- Reuse PostgreSQL and existing workers. Claim bounded batches with expiring leases, commit before network work and fence settlement by token. Atomically persist notification and completion. Retry transient failures with jittered exponential delay, Retry-After and proposed five-attempt limit. Cancel obsolete work, quarantine permanent failures, audit replay with original keys. Reconcile ambiguous external sends before retry. Monitor lag, stale watches, retries, failures and spend without private payloads.
- Persist IANA timezone, local date/time, recurrence anchor, lead, end, enabled flag and version. Key by schedule/version/local occurrence. Advance DST gaps to next valid time, fire once on repeated times and clamp short months without moving the anchor. Invalidate old versions on edit or cancellation. Defer through overnight quiet hours and show next eligible time. Deliver once within approved grace, otherwise record missed. No payment creation or legal notice calculation.
- Derive actor from session, validate bounded inputs and allowlist internal links. Default-deny RLS and review all security-definer grants. Restrict jobs and snapshots to scoped workers. Owner-only watch and preference writes. Recipient-only cursor reads and idempotent read updates with a cutoff for bulk actions. Recheck permissions immediately before delivery, listing, marking and opening. Purge stale cached views on account change.
- Apply category/channel preferences, timezone and quiet hours consistently. Explicit opt-in for watches, area digest, offers and external channels. Keep security messages separate. Recheck current publication, consent, follow, entitlement, group or residence membership and schedule version. On removal, withdrawal, opt-out or deletion suppress pending work and inaccessible history. Rejoining cannot resurrect old deliveries. Never infer group access from residence membership.
- Use generic previews and opaque targets. No addresses, tenancy dates, financial amounts, private messages or household identifiers in previews, partner metrics or logs. Minimise retention and approve purge windows. Count only deduplicated eligible impact excluding author, bots and samples. Require actual evidence use for downstream claims and reassess withdrawals. Separate consented exact-day D7/D30 activity, post-move retention and unpaid behaviour from opens.

## Smallest safe scope and acceptance gates

**Within 30 core hours** prioritise RI-01–05 (25 hours) and RI-08 (5 hours) for private rehearsal with shared UX and QA. Keep manual saved-offer updates clearly labelled. This omits RI-06/07/09 and cannot satisfy full R1b. Without capacity or rights, delay public launch or obtain an explicit scope revision.

**Minimum full R1b** adds one approved periodic source with price and availability history, one verified change path per type, scheduled tenancy and planned-bill reminders, authorised answers, followed-area and shared-group updates, genuine contribution status and an approved opt-in offer path. Use one in-app centre with unread count, categories, pause/settings and safe links. Defer email, new push delivery, predictive alerts and experiments.

| Gate | Evidence required before approval |
|---|---|
| Watch correctness | First snapshot silent, £500 to £525 monthly yields one +£25 alert, repeats silent, incompatible scope or period blocked. Test 404, parser failure, stale recovery, explicit removal, concurrent quota claims, missing credentials and budget pause. |
| Worker resilience | Race two workers, crash after claim and after insert, recover expired lease, reject stale token, replay dead letter once. Prove no lost eligible event or duplicate logical item across sources. |
| Reminder lifecycle | Test Jan 31 → February → Mar 31, both DST transitions, midnight quiet hours, timezone edits, cancellation, missed grace, no duplicate 074 entry and no paid expense. |
| Privacy and moderation | Exercise anonymous, owner, unrelated user, active and removed member and worker across RPC, direct SQL, links, caches and read state. Remove queued content, unfollow, unsubscribe, revoke consent and delete account. Zero cross-user disclosures or demo notifications. |
| Experience and operations | Rehearse real authorised delivery in isolation, cursor boundaries, read counts, keyboard, screen reader, mobile, light/dark and empty/error states. Verify moderator coverage, provider pause, redacted diagnostics, compatible rollback and idempotent recovery. |
| Pilot performance | Under recorded load target 95% of eligible reminders queued within five minutes and 95% of eligible daily watches attempted within 24 hours of schedule. Record denominators and documented outages separately. Targets remain unmeasured. |

## Verification and next decision

Read-only git status/revision, inventory, search and source review plus the local test selection below were performed.

```sh
npm test -- tests/unit/proactive-event.test.ts tests/integration/listing-network.test.ts tests/unit/listing-price.test.ts tests/integration/import-limit.test.ts tests/components/community.test.tsx tests/components/my-home.test.tsx tests/components/demo-isolation.test.tsx
```

**81 passed in seven files, 1.54 s.** Node emitted localStorage warnings. Listing network tests mock DNS and HTTP. These results cover adjacent contracts, import protections and UI behaviours. No live provider, database migration, RLS, concurrent delivery, scheduler restart, browser accessibility, CI, load or production security verification. No installs, deployment or application changes.

Record RI-01 as reviewed locally. Keep launch gates open. Founder and operations approval needed for controlling architecture, source rights and cost, quota/cadence, scheduler host and owner, retention and grace windows, impact definitions, consent policy, shared hours and scope. Keep email pending separate review. After approval and foundation sign-off, proceed with RI-02 under S10 and obtain RI-06 evidence before building checks. Master documents remain unchanged.
