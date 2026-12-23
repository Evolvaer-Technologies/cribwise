# Kribwise — Community Engineering Specification v2.0

**Status:** Proposed engineering specification, 23 December 2026. **Scope:** WS-06, PRD-23–28, 64, 72; interfaces to PRD-75–77. Companion to PRD and Technical Architecture v2.0. Existing KW-801–810 and KW-901–912 remain authoritative pending repository reconciliation. CE identifiers below are specification references, not replacement backlog IDs.

## 1. Outcomes and release boundaries

Community is a standalone destination for residents, prospective renters and newcomers. R1b public launch requires persistent local discussions, area follows, Q&A, structured observations, moderation, reporting, blocking and basic impact. R2 adds automated extraction, corroboration, richer attribution and rewards. Manual founding-member and mission experiments may precede automation. Do not imply an empty or seeded community has genuine members. Launch initially in Chester; expand coverage when participation and moderation capacity justify it. Public browsing is allowed only for approved public content; posting requires an authenticated account.

## 2. User journeys

- Resident follows Chester, sees recent local posts, asks a question, receives a reply notification, marks an answer helpful.
- Renter attaches a known property reference or an unresolved listing URL to a viewing report, chooses audience and separately opts into intelligence use. A report can be corrected or withdrawn.
- Newcomer browses public Q&A without an account; sign-in is requested when contributing or following. No forced disclosure of home address.
- Contributor sees real helpful votes, accepted observations and eligible reach; downstream use appears only when the relevant integration is live.
- Moderator reviews reports, restricts harmful content, records reasons and offers an appeal route. No reward or popularity score overrides moderation.

## 3. Interface and components

Preserve existing routes and blue #304FFE, ink #12121B, yellow #FFDA51 identity, light/dark modes and responsive navigation. Reuse existing community components after auditing their local-only state. Proposed routes: /community, /community/areas/[slug], /community/posts/[id], /community/questions, /profile/impact. Missions remain feature-flagged until R2. Feed tabs: Local, Following, Questions, Latest; personalised For You later. Components: AreaSelector, FollowButton, FeedTabs, PostCard, Composer, StructuredObservationForm, AnswerThread, HelpfulButton, ReportDialog, BlockControl, EvidenceStatus, ImpactSummary. Provide empty, loading, error, restricted, removed and offline states. Cursor pagination (20 items default, max 50); stable ordering by published_at and id. Keyboard access, focus management, labels and screen-reader announcements; no colour-only status.

## 4. Contribution taxonomy

Discussion, question, property discovery, viewing experience, neighbourhood update, transport experience, cost observation, post-move report, correction and local recommendation. Each structured report records observation date, geographic scope, firsthand/secondhand attribution, optional property/unit/offer reference, uncertainty and source type. Cost reports require currency, amount in minor units, period, scope (person/household), actual/estimate/direct debit distinction and included services. Unknown is not zero. Never require bills, tenancy documents or identifying photos for public participation. Attachments deferred until secure upload and moderation are ready. Casual posts do not automatically enter intelligence.

## 5. Proposed relational contracts

Use existing cribwise_ prefix, UUID keys, timestamptz audit fields, foreign keys and additive migrations. Names are logical proposals; reuse existing canonical property and evidence tables.

| Entity | Key fields and constraints |
|---|---|
| community_areas | id, slug unique, label, parent_id, jurisdiction, active |
| area_follows | user_id, area_id composite unique, notification preference |
| community_posts | id, author_id, area_id, kind, audience, group_id nullable, state, current_version, published_at; group_id required only for group audience |
| post_versions | post_id, version unique, body, structured payload schema version, created_at; immutable revisions, restricted historical access |
| community_comments | id, post_id, author_id, parent_id nullable, body, state, version; parent must belong to same post; bounded nesting |
| community_reactions | user_id, target_type, target_id, kind; unique per user/target/kind; enforce valid target through typed FK or transactional validation |
| community_blocks | blocker_id, blocked_id unique; no self block |
| community_reports | id, reporter_id, target reference, reason_code, details, state; private reporter identity |
| moderation_actions | id, actor_id, target/version, action, reason, timestamp; restricted audit |
| moderation_appeals | id, action_id, appellant_id, state, resolution |
| contribution_permissions | contribution/version, purpose, granted_at, revoked_at, policy_version; separate from public visibility |
| observation_candidates | source version, extraction version, claim type, span, scope, date, uncertainty, state, evidence reference |
| impact_events | id, event_type, subject/version, actor pseudonymous reference where needed, origin, occurred_at, dedupe_key unique |
| impact_rollups | contributor_id, metric, period, count, computed_at; private by default |

Index published posts by area and cursor, comments by post and cursor, follows by user, reports by state and time, jobs by due time. Use checks for enumerations, bounded text, valid dates and payload size. Do not create duplicate observation or outbox tables if canonical ones exist.

## 6. State and access rules

Post states: draft → pending_review → published or rejected; published → restricted/withdrawn; edited content creates a new version subject to applicable review. Historical versions cannot leak through public endpoints. Observation states: candidate → review → accepted/rejected; accepted → disputed/superseded/withdrawn. Publication does not mean factual verification. RLS enabled on all user-facing tables; deny by default. Anonymous users read only approved public posts. Authors manage own drafts and request edits/withdrawals; they cannot set moderation state. Group reads require current membership. Reports visible to reporter only through limited status view and authorised moderators; no public reporter identity. Blocks filter personalised interactions and feeds, not a promise of invisibility on the public web. Service role stays server-only. Reauthorise background jobs and cached results after revocation. Test anonymous, author, unrelated user, group member, removed member and moderator roles.

## 7. API contracts

Proposed same-origin endpoints or equivalent existing server actions. Authenticate writes; derive actor from session, never request body. Validate bounded JSON, apply quotas and return stable error codes (UNAUTHENTICATED, FORBIDDEN, INVALID_INPUT, CONFLICT, RATE_LIMITED, UNAVAILABLE). Avoid existence leaks for inaccessible records. Mutations accept idempotency key where retries matter; version checks on edits.

| Method and route | Input / output |
|---|---|
| GET /api/community/feed | area, tab, cursor, limit → authorised items, nextCursor |
| POST /api/community/posts | kind, audience, areaId, body, structuredData, permission choice → id, version, state |
| PATCH /api/community/posts/:id | expectedVersion, changes → version, state |
| DELETE /api/community/posts/:id | expectedVersion → withdrawal status |
| GET/POST /api/community/posts/:id/comments | cursor or body,parentId → thread or comment |
| PUT/DELETE /api/community/reactions | target, kind → own reaction state |
| PUT/DELETE /api/community/areas/:id/follow | preferences → follow state |
| POST /api/community/reports | target, reason, bounded details → report receipt |
| PUT/DELETE /api/community/blocks/:id | → own block state |
| GET /api/community/impact | period → metric counts, asOf, coverage |
| POST /api/community/observations/:id/withdraw | → withdrawal receipt and processing state |

Moderator endpoints require separate roles and audit; no client-set authorisation. Initial limits to validate: post 4000 chars, comment 2000, 10 posts/hour and 30 comments/hour per account; shared rate limits, abuse controls and ingress byte caps. These are hypotheses, not existing configuration.

## 8. Intelligence pipeline (R2)

Transactional outbox records eligible contribution/version references. Worker rechecks permission, audience, moderation and version before processing. Extract typed candidate claims with source spans, dates, attribution, negation, uncertainty, scope and entity candidates. Treat all post text as untrusted; no tools, arbitrary URLs or instructions from content. Validate schema and numerical units; abstain on ambiguity. Resolve properties conservatively, never merge on fuzzy address alone. Review candidate, deduplicate, corroborate or retain contradiction, apply expiry and publish only eligible evidence. Aggregates require comparable period/scope and a documented minimum sample (pilot hypothesis five distinct contributors, higher if reidentification risk); suppress sparse cells and differencing. Show source type, recency, count and disagreement. Withdrawal invalidates dependent projections and queued work. No automatic LLM publication or claims of verification. R1b can use manually reviewed structured observations.

## 9. Impact and growth interfaces

Emit community.post.created, community.post.viewed, community.answer.helpful, observation.accepted, observation.withdrawn, comparison.evidence.used and passport.evidence.used with event ID, subject/version, origin and minimal references. Transactional outbox for durable state changes. At-least-once delivery; unique consumer dedupe key. Count distinct eligible viewers per contribution and period, exclude author, demo, bots and repeat refreshes; label reach as measured eligible views, not decisions influenced. Helpful votes count current valid reactions; accepted observations count current eligible records. Comparisons enriched require actual authorised evidence use, deduplicated by comparison/version and observation. Do not claim savings or reveal viewer identities. Withdrawals and reversals update rollups; publish as-of time. Rewards subscribe only to approved qualifying events, never raw views or positive sentiment. Separate XP from spendable ledger; no automated reward launch until caps, fraud controls and budget reservations exist. Notify on replies and meaningful impact milestones with opt-outs and quiet hours.

## 10. Trust, safety and operations

Moderation guidelines prohibit harassment, discriminatory housing preferences, doxxing, scams, unlawful content and unsupported accusations about identifiable individuals. Provide report, block, correction and appeal paths. Escalate urgent safety reports to human review; publish clear service limits, not a promise of 24/7 moderation. Use text-only launch if secure media is not ready; later private upload quarantine, file signature/size checks, metadata stripping, scanning and authorised delivery. No remote image hotlinking by default. Review UK privacy, consumer review and online safety obligations before public launch; this specification is not legal advice. Keep retention schedule, deletion/export workflow and access audit; minimise identifiers and logs. No sale of private records. Seed data stays explicitly demo-only.

## 11. Modular implementation tasks

Each CE reference maps to existing KW tasks after S1-01. Do not implement all at once. For each: inspect existing code, propose minimal diff, preserve routes and design, write tests, report changed files, commands/results, risks and rollback; stop before production deployment.

| Ref | Deliverable | Dependency | Acceptance |
|---|---|---|---|
| CE-01 | Read-only community inventory and traceability | S1-01 | Existing demo/real boundaries documented |
| CE-02 | Persistent post/version schema and RLS | CE-01, auth baseline | Cross-account and draft isolation tests pass |
| CE-03 | Area catalogue and follows | CE-02 | Follow persists; stable area identity |
| CE-04 | Feed and composer | CE-02/03 | Cursor, reload, empty/error states |
| CE-05 | Comments and Q&A | CE-04 | Thread integrity, persistent answers |
| CE-06 | Helpful reactions and blocks | CE-05 | Idempotency, blocked interactions |
| CE-07 | Reporting, moderation, appeals | CE-02 | Audit and restricted visibility |
| CE-08 | Structured reports and permission | CE-04/07, property contracts | Explicit consent, unknown fields preserved |
| CE-09 | Shared outbox and notification adapter | CE-02, shared infrastructure | Retry/revocation tests |
| CE-10 | Impact events and dashboard | CE-06/08/09 | Deduped real metrics, no demo events |
| CE-11 | Public launch safety and accessibility gate | CE-01–10 | RLS, abuse, moderation and browser checks |
| CE-12 | Secure media | CE-07 | Quarantine, access, metadata tests |
| CE-13 | Candidate extraction | CE-08/09 | Typed output, source spans, abstention |
| CE-14 | Corroboration and evidence projections | CE-13 | Conflicts and withdrawal propagated |
| CE-15 | Downstream attribution and missions adapter | CE-10/14 | Actual evidence use; no double rewards |

CE-12–15 are conditional R2 enhancements. CE-09 shares infrastructure with Living; avoid duplicate implementation. The 45-hour community allocation plus shared allocations is a capacity hypothesis, not an estimate; reconcile and simplify before committing.

## 12. Acceptance and evaluation

Test persistence, anonymous and cross-account access, removed group member, edit/version conflict, duplicate reactions, report confidentiality, blocked interaction, moderation withdrawal, consent revocation during job execution, stale cache, duplicate event replay, synthetic data isolation, pagination, accessibility and provider failure. Use disposable database and synthetic fixtures, never production data. Research E4: proposed 200 labelled eligible/synthetic posts; extraction precision ≥95%, recall ≥85%, numeric accuracy ≥98%, contradiction macro-F1 ≥0.85; targets not results. Group splits by source/property to reduce leakage. Track activation, unrewarded repeat visits, useful contribution rate, moderation burden, time to first answer, accepted observations and downstream use. Proposed pilot targets: 100 genuine beta users, 50 eligible observations, 25% activated contributor rate; measure denominators and cohort windows. Public release requires approved moderation ownership, privacy review, no critical access-control failures, reliable withdrawal and feature-flag rollback.

## 13. First Codex prompt

Read AGENTS.md, PRD v2.0, architecture v2.0 and this specification. Execute CE-01 only as part of S1-01. Inspect existing community routes, components, local demo state, Supabase migrations, auth/RLS, event infrastructure and tests. Map CE-01–15 to existing KW-801–810, KW-901–912 and related tasks using repository evidence; preserve IDs. Identify reuse, gaps, dependencies, risks and smallest safe R1b implementation. Estimate effort against 45 community hours and shared allocations. Write docs/specifications/community-reconciliation.md and propose updates to task traceability and NEXT_TASK. Do not change app behaviour, install packages, apply migrations, call external providers or deploy. Report actual checks and blockers; stop for approval.

## 14. Open decisions

Approve area granularity, moderation staffing, public indexing policy, retention periods, aggregate thresholds, supported attachment types and provider costs. No live repository inspection, implementation, migrations or tests were performed for this document. The next specification is Living, followed by Rewards and Growth, Retention Infrastructure and Local Commerce.
