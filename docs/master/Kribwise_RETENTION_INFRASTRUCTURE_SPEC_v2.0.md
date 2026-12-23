# Kribwise Pulse — Retention Infrastructure Engineering Specification v2.0

Status: proposed; 23 December 2026. WS-08, R1b/P0 basic scope. Companion to PRD v2.0 and Technical Architecture v2.0. No repository verification or implementation performed. Pulse is a proposed internal name, not a new navigation requirement.

## 1. Purpose and scope
Deliver useful, timely updates throughout searching, moving and living. In-app notifications are the initial channel; optional email digest follows provider and compliance approval. Push, predictive targeting and advanced monitoring are later enhancements. Do not optimise for notification clicks at the expense of user utility. Preserve existing routes, guest comparisons, branding and cribwise_ database prefix.

## 2. Traceability
PRD-47 and 69: supported property monitoring; 64: area follows and Q&A; 67: user-defined reminders; 68: shared notifications; 70: household activity; 71: offers; 72 and 28: contribution impact; 79: retention experiments. Map proposed RI IDs below to authoritative KW-1601–1618 and other existing tasks during S1-01 reconciliation; do not duplicate implementation. Living LE-07 and Community CE-09 consume the same service.

## 3. Event catalogue and delivery defaults
| Event | Trigger | Default policy |
|---|---|---|
| listing.change.detected | confirmed comparable price or explicit availability change | opted-in watch, in-app |
| listing.check.failed | provider error | status on watch screen; no removal alert |
| community.answer.created | authorised answer to own question | in-app, configurable |
| area.activity.digest | eligible new public posts in followed area | optional digest |
| reminder.due | current schedule occurrence | chosen channel and time |
| group.activity.created | explicitly shared group activity | member only, configurable |
| observation.accepted | accepted contribution | in-app |
| impact.milestone.reached | genuine deduplicated milestone | optional in-app |
| offer.published | relevant approved offer | marketing opt-in only |
| evidence.materially.changed | authorised evidence update | opt-in, later advanced |

## 4. Monitoring contract
Only approved providers and sources with documented access, storage and redistribution rights. No circumvention of blocks or automated scraping of unsupported portals. A user may manually update a saved offer; clearly label manual versus monitored. Reuse safe fetch protections, bounded bodies, total deadline, DNS pinning, redirect validation, shared quotas and provider budgets. Monitor canonical offer/source, not all units at an address. Group identical permitted checks across subscribers, then fan out with per-recipient authorisation. Store source, checked_at, observed_at, currency, amount_minor, period, scope, availability, evidence version and outcome. Outcomes: success, unavailable, unsupported, throttled, parse_failed, error. Availability: available, explicitly_unavailable, unknown. A 404, timeout or changed markup alone is not proof of removal. Never compare monthly rent with weekly rent or per-room with whole-home without explicit normalisation and equivalent scope. First snapshot establishes baseline; no change alert. Material change uses comparable confirmed observations; suspicious changes go to review. Retain last successful snapshot separately from last attempted check. Display stale/unknown and last checked time. Pilot proposed daily cadence, not real-time, subject to provider terms and costs. Free pilot cap three active watches per account; configurable, not hardcoded. Pause rather than delete when entitlement expires.

## 5. Scheduling and reminders
Store user timezone (IANA), local date/time, recurrence, end condition, lead time, version and enabled flag. Resolve daylight-saving gaps by next valid local time and repeated times by one occurrence; document and preview policy. Monthly day 29–31 clamps to last day of shorter month without drifting subsequent months. Unique occurrence key schedule/version/local occurrence. Edits cancel obsolete pending occurrences; worker checks current version immediately before delivery. Missed occurrences within a configured grace window may deliver once; older ones marked missed. Recurring bills remain planned until user confirms payment. Tenancy dates are user records, not legal notice determinations. Quiet hours defer nonurgent notifications; show next eligible time. No emergency notification guarantee.

## 6. Logical schema
All identifiers UUID unless existing contracts differ; timestamps UTC; additive migrations only. Exposed tables RLS default deny. Server-generated recipient and event identifiers.
| Entity | Key fields / constraints | Access |
|---|---|---|
| listing_monitors | owner, offer, source, cadence, next_check, state, version; unique active owner/offer/source | owner |
| listing_snapshots | source, offer, observed_at, checked_at, amount_minor, currency, period, scope, availability, outcome, evidence_ref | restricted; authorised projection |
| notification_preferences | owner, category, channel, enabled, quiet_start/end, timezone, consent_version | owner |
| reminder_schedules | owner, target, recurrence, local_time, timezone, version, enabled | owner |
| reminder_occurrences | schedule, version, occurrence_key, due_at, state; unique key | owner read; worker write |
| notifications | recipient, event_id, category, safe summary, target_ref, created_at, read_at, expires_at; unique recipient/event/category | recipient read/update read state |
| delivery_attempts | notification, channel, dedupe_key, status, attempts, next_attempt, provider_ref | restricted worker |
| outbox_events | event_id, type, aggregate_id, version, origin, occurred_at, minimal payload | restricted worker |
| jobs | kind, dedupe_key, due_at, lease_until, attempts, state, error_code | restricted worker |
| impact_events | contribution_version, eligible actor pseudonym, target, type, dedupe_key | restricted |
| impact_projections | contributor, period, metric, count, updated_at | contributor |

## 7. API contracts
Reuse server actions where appropriate; validate runtime schemas and derive identity from session. GET /api/monitors returns own watches with status and timestamps; POST creates approved watch with quota check; PATCH /api/monitors/:id pauses/resumes; DELETE removes subscription. GET /api/notifications?cursor= returns recipient-only paginated safe payload; PUT /api/notifications/:id/read idempotent; POST /api/notifications/read-all bounded to current recipient and cutoff; GET/PUT /api/notification-preferences; GET/POST /api/living/reminders and PATCH/DELETE /api/living/reminders/:id; GET /api/profile/impact returns authorised aggregate counts. Standard errors: 400 invalid, 401 unauthenticated, 404 inaccessible, 409 version conflict, 429 quota, 503 temporary failure. Never expose provider secrets or raw errors. Notification target access is rechecked on open.

## 8. Durable processing
Write domain change and outbox event in one transaction. Scheduler claims bounded batches with row locks/skip locked and expiring leases; no long network requests inside DB transactions. At-least-once processing, idempotent consumers, unique dedupe keys and atomic state transitions. Job states queued, leased, succeeded, retry_wait, dead, cancelled. Exponential backoff with jitter, respect Retry-After, bounded attempts (proposed five), dead-letter review and audited replay. Email provider idempotency where available; ambiguous delivery reconciled before retry, not exactly-once promise. Recheck current membership, preferences, schedule version, consent, source eligibility and entitlement immediately before delivery. Revocation suppresses pending deliveries; already delivered email cannot be recalled. Use existing approved scheduler/worker, not browser timers. No new Redis/Kafka unless measured need.

## 9. Notification experience
Global bell, unread count, cursor-paginated inbox, categories All/Property/Community/Living/Groups/Impact/Offers, read/unread, deep link and settings. Safe previews omit addresses, balances, private messages and tenancy details. Settings per category/channel, digest frequency, quiet hours, timezone, pause watch and unsubscribe. Essential account/security messages separate from marketing. No promotional messages without appropriate permission; assess UK GDPR/PECR and provider terms before email activation. Accessibility: keyboard, screen reader labels, visible focus, non-colour status, mobile and light/dark themes. Empty states truthful; demo data visibly isolated.

## 10. Impact and analytics
Deduplicate eligible unique viewers per contribution and defined reporting window; exclude author, bots, demo/test and repeat refreshes. Helpful votes reflect current valid reactions. Downstream use requires actual authorised evidence inclusion in a comparison/passport, not merely generation or retrieval. Corrections/withdrawals trigger projection reassessment. Do not claim a decision or saving from a view. Store minimal pseudonymous attribution, not private expense payloads. Report D7/D30 retention as qualifying activity on exact cohort day after activation; separately report post-move day 30 and unrewarded meaningful activity. Define activated users, eligible cohorts, exclusions and denominators before launch. Monthly Meaningful Housing Decisions and Monthly Meaningfully Engaged Residents remain separate; deduplicate per journey/user as appropriate. Track delivery failures, opt-outs, useful actions after notification, complaints, stale watches and queue lag. Do not equate opens with value.

## 11. Cost and operations
Example: 100 users × 3 watches × 30 daily checks = 9,000 subscription checks/month before deduplication; at hypothetical £0.002 per provider check = £18 if no deduplication. Not a provider quote. Shared check count depends on unique permitted source/offer combinations. Set provider daily/monthly quotas, concurrency, cost alarms and kill switch; stop nonessential checks at budget ceiling and show paused status. Proposed pilot operational targets: 95% eligible reminders queued within 5 minutes of due time under tested load; 95% eligible daily watches attempted within 24h of scheduled time, excluding documented outages; zero known cross-user leaks or duplicate logical notifications in tests. Not SLA. Monitor oldest job age, retries, dead letters, provider error rates and spend. Runbook: pause provider, inspect redacted failures, correct parser, replay safely, restore service and communicate stale data. Retention periods require approved policy; avoid indefinite raw payload retention.

## 12. Acceptance tests and release gate
- First snapshot no alert; comparable £500 to £525 monthly creates one +£25 alert; repeated snapshot no duplicate; incompatible scope/period no misleading delta.
- Timeout/404/parser error leaves last known status and marks stale; explicit source unavailability can notify; recovery does not invent a price change.
- Concurrent workers and retry after crash create one logical notification; lease expiry recovery; dead-letter replay idempotent.
- Monthly 31st schedule handles February and returns to 31st; DST gap/repeat produces one occurrence; quiet hours crossing midnight; schedule edit/cancel suppresses stale job.
- Recurring bill reminder never creates paid expense. Removed group member cannot receive pending notification or access target. Second account cannot read/update another inbox or watch. Test anon/owner/second user/member/removed/service roles and storage/cache equivalents.
- Marketing opt-out suppresses queued offer digest; private details absent from email/logs; account deletion cancels watches and pending jobs; demo events never produce real notifications or impact.
- Keyboard/mobile/light-dark inbox, pagination, unread state, accessible status; no provider key fallback; budget exhaustion visible and safe.
- R1b requires approved monitoring source, real end-to-end in-app delivery, scheduler recovery, access tests, moderation and rollback. If source rights unavailable, manual watch updates are clearly labelled and automated monitoring remains blocked; do not claim full launch gate passed without approved scope change.

## 13. Modular tasks
| ID | Task | Dependency | Gate |
|---|---|---|---|
| RI-01 | Repository reconciliation | S1-01 | R0 |
| RI-02 | Event/outbox/job contracts and schema | identity/RLS | R1b |
| RI-03 | Worker leases, retry, replay and budgets | RI-02 | R1b |
| RI-04 | Preferences and safe inbox | RI-02 | R1b |
| RI-05 | Reminder schedules and occurrences | RI-03/04, Living | R1b |
| RI-06 | Provider approval and watch contracts | property identity | R1b |
| RI-07 | Snapshot checks and change detection | RI-03/06 | R1b |
| RI-08 | Community/area/group event integration | RI-04, community/groups | R1b |
| RI-09 | Impact and offer event integration | RI-04, impact/offers | R1b |
| RI-10 | Notification centre UX and deep links | RI-04 | R1b |
| RI-11 | Optional email digest and unsubscribe | RI-04, legal/provider approval | conditional |
| RI-12 | Retention analytics and experiments | eligible events | R2 |
| RI-13 | Security, concurrency, accessibility and release | all launch tasks | R1b |

Existing 30h capacity allocation is not a bottom-up estimate. Proposed allocation: reconciliation 3h, jobs/events 7h, preferences/inbox 5h, reminders 5h, monitoring 7h, integrations 3h; shared testing and UX allocations separate. Aggressive and likely insufficient if no reusable scheduler exists. Re-estimate after audit; delay launch or approve scope/capacity change rather than bypass safety. Email and advanced monitoring deferred if needed.

## 14. Codex prompt — RI-01
Read AGENTS.md, PRD v2.0, architecture v2.0, Community/Living/Rewards specs, this specification, technical audit and backlog. Inspect existing notification routes, schedules, provider integrations, safe fetch, auth/RLS, groups, events, CI and deployment configuration. Record commit and working tree; identify reusable code and missing dependencies. Map RI-01–13 to original KW/sprint IDs, especially KW-1601–1618; reconcile CE-09 and LE-07. Assess provider rights as unverified unless documented, smallest safe R1b scope, bottom-up effort against 30h and shared allocations, privacy and reliability risks. Produce docs/specifications/retention-reconciliation.md and proposed traceability/dependency/status updates. Run only safe local checks already available; report actual results. No app changes, dependency installation, external calls, migrations or deployment. Stop for approval.

## 15. Open decisions
Approve monitoring sources and cadence, free watch quota, scheduler hosting, email provider and consent policy, retention windows, missed-reminder grace period, impact metric definitions, operational owner and capacity. Next specification: Local Commerce. No live repository inspection, provider verification, code changes or tests performed in preparing this document.
