# RG-01 · Rewards and Growth reconciliation

23 December 2026 · WS-13 · main at 8bfefde plus local planning documents · proposal for approval

**Recommendation** Keep R1b useful without incentives. Measure genuine unpaid activity first. Consider a five-place Chester pilot only after written approval. Reserve a separate R2 decision for automation and R3 for local business attribution. No offer, spend, entitlement or engineering allocation is authorised here.

## Basis and limits

Reviewed [engineering instructions](../../AGENTS.md), [PRD v2](../master/Kribwise_PRODUCT_REQUIREMENTS_v2.0.md), the [v2 architecture amendment](../master/strategy-v2/TECHNICAL_ARCHITECTURE.md) alongside [D03 v1](../master/Kribwise_TECHNICAL_ARCHITECTURE_v1.0.md), [Community](../master/Kribwise_COMMUNITY_ENGINEERING_SPEC_v2.0.md), [Living](../master/Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md), [Rewards §1–16](../master/Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md), [D04](../master/Kribwise_MASTER_BACKLOG_v1.0.md), its [v2 crosswalk](../master/strategy-v2/MASTER_BACKLOG.md), [dependency matrix](../master/DEPENDENCY_MATRIX.md), [technical audit](../audits/kribwise-technical-audit.md) and [foundation validation](../audits/S1-02.md).

A standalone D03 v2 with ADR-011–013 was not located. Confirm the authoritative decisions and [S1-01](../master/S1-01.md) sign-off before accepting new schema or sprint assignments. The earlier audit's demo findings need qualification given the persistent paths below. Local files include untracked drafts, so the commit alone cannot reproduce this planning baseline. Database deployment and live grants remain unknown.

## Evidence and proposed implementation status

Paths below are repository relative. Migration numbers refer to infra/migrations. Each row separates inspected capability from outstanding proof.

| Area | Reusable evidence | Gap or restriction |
|---|---|---|
| Identity | apps/web/app/account-session.tsx scopes library and housing profiles. onboarding/profile.tsx observes Supabase sessions and loads the user. | Bind one rewards account to the authenticated user across profiles. Revalidate server-side. Editable preferences, profile switches, guests and demo sessions confer no eligibility or admin rights. |
| Community | apps/web/app/community/page.tsx has sample and unconfigured paths. Migrations 012–018 cover entries, permissions, reliability, reactions and contribution_impact. packages/client/community.ts reads impact. | Approval counts alone cannot establish unique reach, continuing permission or actual evidence use. Exclude sample=1, local questions, group demos, example comparisons and seeded records at source and consumption. Require CE-10 reconciliation and CE-15 for downstream attribution. |
| Living | 079_living_research.sql separates voluntary research from household records. | No automatic reward event from a bill, expense, membership, private decision or reminder. Require distinct purpose permission and an eligible redacted reference for any later study. Exclude this path initially. |
| Delivery | 008 job infrastructure, 041–043 monitoring events, packages/contracts/proactive-event.ts and infra/workers/proactive-intelligence.mjs provide durable processing patterns. 018 and 074 support notifications. | Share CE-09 delivery and the existing inbox with Living. Add producer validation, replay protection and withdrawal handling. Notification delivery cannot qualify an award. |
| Growth | packages/contracts/growth.ts, apps/web/lib/growth.ts, app growth context and profile settings, 094–096 provide gated, consented events, delivery deduplication, throttling and cohort measurement. | A first-consent, single-use 14-day invite records a channel and consumes the code. It cannot reconstruct a verified pair. Analytics withdrawal and retention must continue to work independently. Never infer past awards from analytics. |
| Commerce | 044_commercial_infrastructure.sql provides entitlement_grants, grant_cribwise_promotion, revoke_cribwise_entitlement, check_cribwise_capability and usage reservations. apps/web/app/api/commerce contains checkout and webhook paths. | Verify transaction privileges, unique source references, costs and non-overlap for each benefit. A payment webhook, usage allowance or promotional grant alone cannot establish a point balance. |
| Partners and operations | 067–070 cover consented referrals, conversion and commission reversal. 081–093 contain restricted operations, review, audit and flag patterns. | Add reward-specific permissions, independent review and budget approval. Keep commission, organic rankings and point accounting independent. No verified voucher issuer integration identified. |

Repository searches across apps, packages and infra found no dedicated KribPoints account, qualification, spend or XP ledger implementation. Treat RG-02–13 as proposed, including where adjacent services have tests.

## Proposed master traceability and engineering estimates

Use these rows as annotations to existing PRD records. D04 has no dedicated rewards delivery IDs. Sprint and KW entries identify existing dependencies only. Keep unmapped ownership explicit until the consolidated backlog is approved. Hours are incremental low / planning / high engineering estimates including feature tests. RG-13 covers cross-service validation separately.

| Spec | PRD | Existing sprint and KW anchors | Prerequisites and incremental deliverable | Hours |
|---|---|---|---|---|
| RG-01 | 75–79 | S1-01, S1-02 · S1 KW-101–108 | Global reconciliation sign-off outstanding. This report covers local review and pilot rules | — |
| RG-02 | 77, 79 | S15 KW-2301–2306 measurement only | RG-01 and founder approval. Restricted manual register, funding, terms | operations |
| RG-03 | 75–77 | S10 KW-1601–1618, S5 KW-810 | CE-09 and durable outbox. Source contracts, consumer and qualification keys | 8 / 12 / 18 |
| RG-04 | 75 | S1 KW-101–108 access foundation, S11 KW-1701–1715 adjacent | RG-03. Accounts, immutable posting functions, RLS and reconciliation | 12 / 18 / 28 |
| RG-05 | 75–77 | S5 KW-807–810, S13 KW-2217 | RG-04. Policy versions, holds, cap counters, funded issuance and reversal | 10 / 16 / 24 |
| RG-06 | 75 | S5 KW-809–810 | RG-03. Separate XP postings, revocation and recognition | 6 / 8 / 14 |
| RG-07 | 75, 78 | S11 KW-1701–1715, KW-2006–2012 | RG-04 and central entitlements. Catalogue, stock, debit, grant and failure reconciliation | 16 / 24 / 38 |
| RG-08 | 76 | S1 KW-101–108, S15 KW-2310 | RG-05 and auth. Pair attribution, activation proof, holds and two-sided posting | 10 / 16 / 26 |
| RG-09 | 77 | S5 KW-807–810, S13 KW-2209–2210 | RG-05 and CE-08. Funded missions, claims, submissions and review | 12 / 18 / 30 |
| RG-10 | 75–77 | S5 KW-810, S10 KW-1601–1618 | RG-06–09 and CE-10. Accessible member views, claims, history and appeals | 10 / 16 / 26 |
| RG-11 | 75–78 | S13 KW-2202, KW-2209–2210, KW-2214–2218 | RG-04–09. Reviewer permissions, fraud queue, independent appeals, audit and pause | 10 / 16 / 26 |
| RG-12 | 79, 78 | S15 KW-2301–2310, KW-2315, S11 KW-2009–2011 | RG-02 and consented baseline. Exposure, cohort separation and cost reporting | 6 / 10 / 18 |
| RG-13 | 75–79 | S13 KW-2218, S14 KW-2401–2424, S15 KW-2315 | RG-03–12. Isolation, races, failure, recovery and release rehearsal | 14 / 22 / 36 |

**Total 114 / 176 / 284 hours.** Assumes existing auth, CE adapters, moderation, entitlement and analytics foundations pass their own gates. Includes one internal benefit and simulated external failure tests. Excludes live partner onboarding, new providers, missing shared infrastructure, legal review and ongoing operations. R3 needs a fresh provider estimate. The 455 hours already comprise 300 core, 65 research, 50 QA and 40 contingency. Automation has no reserved hours. The planning case would consume 59% of core or raise total need to 631 hours if additive. Preserve Community's 45 and Living's 35 hours. Do not charge shared work twice.

## Proposed dependency matrix and release order

1. Keep S1-01 first globally. Close S1-02 isolated database checks. Establish unpaid baseline, CE-08 permission, CE-09 delivery and CE-10 genuine impact independently of rewards. Keep KW-2113 and KW-2116–2117 as later Living consent and lifecycle gates without assigning a new sprint.
2. RG-02 may run manually before R1b after approval. RG-12 can predefine metrics then. R1b has no dependency on participation, recruitment or pilot success.
3. R2 after capacity approval, build RG-03 then RG-04 and RG-06. Introduce common budget locks with RG-05 before enabling RG-07–09. Define RG-11 permissions before any write path opens. Integrate RG-10, finish RG-11–12 and require RG-13 before activation. Start with genuine comparisons, qualified referrals and neutral missions only. Hold downstream awards for CE-15.
4. R3 requires an approved offer owner, terms, withdrawal, reconciliation and privacy-safe aggregate reporting for PRD-78. Defer ambassador recruitment until duties, safety, compensation and contractual review are approved.

## Proposed qualification and accounting design

Use additive PostgreSQL structures with existing cribwise_ conventions, UUID keys, constrained states, foreign keys, server timestamps, integer points and integer GBP pence. No new broker. Logical names below follow §8.

- **Source proof.** Commit an outbox row with the authoritative domain change. Include event ID, type, schema version, occurrence time, opaque actor and subject references, trusted origin and correlation ID. Allowlist production producers. Reject unknown origin, fixtures, bots, staff tests, self-interaction and fabricated activity. Never trust client event names, amounts or prices. Handle at-least-once delivery with unique event receipts, bounded retries, dead letters and reconciliation.
- **Qualification.** Derive reward_accounts from current auth. Pin approved reward_rules by effective version. Record reward_qualifications with unique account, underlying activity and action plus a non-stacking activity constraint across campaigns by default. New delivery IDs, edits and rule updates cannot remint. Recheck current permission, source version, eligibility and moderation under lock. A withdrawal tombstone blocks late approval. Pending reserves capacity but has zero spending power. Record rejection reasons and release holds. Commit approval, signed reward_ledger credit and outgoing event together.
- **Policy.** Proposed limits of 500 per day, 2,000 per month and five qualified referrals per month require approval and published time boundaries. Lock account and period counters including pending commitments. Recheck on posting across period changes. Reject over-cap commitments before promising an award. Initially no expiry. No purchase, transfer, gifting, cash withdrawal or debt collection.
- **Recognition.** reputation_ledger has independent versioned grants and reversals for approved participation only. Exclude onboarding, commercial activity and referrals. XP cannot pay for anything, establish truth, change ranking or confer privileges. Deduplicate reach by eligible viewer and item, helpfulness by independent actor and item, downstream use by actual authorised decision reference. Exclude authors, removed activity and synthetic traffic. Suppress identifying small groups. Never claim inferred savings.
- **Funding.** campaign_budgets store approved currency, ceiling, committed, spent and version. Require nonnegative amounts and spent + committed ≤ ceiling at campaign and parent levels. Reserve maximum liability before publication, including both referral sides and bounded fulfilment costs. Block unknown or unlimited AI cost. Price outstanding points conservatively against the highest permitted cost per point, rounding up. Reprice and secure extra backing before catalogue changes. Keep funded lots per campaign through mixed-source spending. Move backing once from open slots to claims, pending awards, issued points and reserved benefits. Settle actual cost into spent and release only verified surplus. Unused slots can expire. Outstanding points remain backed after campaign closure.
- **Redemption.** Bind request key and payload hash to actor. Same request returns the stored result, conflicting reuse fails. Lock all affected rows in a common order across writers, sorted within each class by ID, covering parent and campaign budgets, accounts, caps, source, stock and fulfilment. Recheck active terms, server price, funding, eligibility, stock and sum of posted deltas. Create reward_redemptions, consume stock, post debit, grant one non-renewing central promotion with unique redemption reference and write audit/outbox in one transaction. Roll back all on failure. Block overlapping benefits until explicitly allowed.
- **External failure.** Persist pending debit, stock hold, backing and issuance job atomically. Use one provider reference with verified deduplicated callbacks. Quarantine unknown outcomes and query status before retry. On definitive non-issue restore stock, point backing and one linked credit atomically. Never both fulfil and refund. Disable issuers without safe reconciliation.
- **Reversals.** Cancel pending awards on invalidation. For issued awards append one unique opposite entry linked by reversal_of and restore or release backing as appropriate. Freeze spending and escalate consumed benefits or insufficient balance before posting an unsafe debit. Preserve spent cost until recovery is confirmed. Never erase history or create negative disposable balances. Require reason, independent approval and audit for adjustments. Reconcile daily against sources, balances, grants, stock, partner receipts and budget totals.

## Abuse, access and experience

**Referral qualification.** Separate opaque referral_codes from analytics invites. With explicit attribution permission bind the first eligible referrer at registration, proposed 30-day window and unique referee per campaign. Require a real comparison, authorised household decision or approved contribution. Login alone fails. After a proposed seven-day review hold, approve both 200-point credits atomically or neither. Reject self-referrals and reciprocal loops. Review account clusters, repeated content and velocity without treating a shared network or household as proof. No address book upload or automated solicitation. Show only coarse status to referrers.

**Missions.** Publish neutral questions with safe area scope, dates, criteria version, maximum slots, disclosure, moderator and appeal route. Atomically claim an expiring slot. Deduplicate mission_submissions by participant and underlying evidence. Prevent duplicate claims across expiry and submission races. Require independent review of coordinated voting, copied reports and reviewer conflicts. Never pay for sentiment, ratings, public reviews, popularity or suppression of criticism. Disclose incentives on any separately authorised reuse.

**Access.** Owner-only RLS and restricted projections for history and redemptions. Public access limited to approved active summaries. Deny direct browser writes to financial, qualification, XP and budget records. Reauthorise server requests, scope reviewer roles with MFA, separate requester and approver, append reward_reviews with reason and independent appeal. Exclude raw posts, addresses, comparison details, household finances and referral pairs from logs, notifications and partner analytics. Restrict linkage retention, document deletion and pseudonymise necessary audit records under an approved schedule.

**Interface proposal.** Preserve current routes and tokens. Gate /rewards, /community/missions and /profile/impact separately. Follow §10 for summary, cursor history, catalogue, redeem, referral status, claim, submit and appeal. Limit body sizes and rates. Return typed eligibility, pending, duplicate, stock, balance and funding errors. Show separate available, pending, XP and real impact states including honest zero states. Use the shared notification centre with current audience checks and generic previews.

## RG-02 decision proposal · smallest manual pilot

The three-month £500 scenario sits inside £8,000. Its proposed envelopes are £300 ambassador, £100 research, £50 voucher, £25 premium marginal cost and £25 contingency. None is authorised. Do not promise 100 passes without proven maximum cost within £25 and available entitlements.

- Offer at most five consenting Chester participants one private, neutral area-information gap exercise each. No visit, exact address, publication or favourable answer required. Use a named, non-transferable £5 merchant benefit only with approved terms and confirmed all-in cost ≤ £5 each. Reserve 2,500 pence once against the voucher envelope before inviting anyone. No additional research charge, points, XP, referrals, subscription or cash. If unavailable, run unpaid discovery only with clear advance disclosure.
- One custodian serialises changes in a restricted versioned register. Record campaign and terms version, ceiling, slot, opaque participant, consent, submission reference, decision, reason, two sign-offs, reserved and spent pence, unique issue receipt, expiry, dispute and reconciliation date. Keep contact details separately. No concurrent offline copies. Verify eligibility and remaining stock before each issue. Pause uncertain delivery and resolve against receipts. Release unused reservations after closure and appeals. Honour existing obligations.
- Estimate 3 hours for terms and register setup, 2 for recruitment, 2.5 for five reviews and issue checks, 1.5 for reconciliation and follow-up. Total 9 staff hours excluding specialist approvals and disputes. No engineering required. Pause on funding mismatch, suspected abuse, privacy incident or unavailable reviewer. Do not expand without a capacity and usefulness review.
- Predefine activation and eligible cohorts before recruitment. Measure accepted unique submissions per participant, actual incremental cost per acceptance, review time, abuse losses and unrewarded meaningful activity on days 7 and 30 after activation and after incentives stop. Separate exposed, rewarded and unexposed cohorts with consent. Keep zero denominators unavailable. Track outstanding, redeemed and reversed awards separately in R2. Suppress small cells. Five participants test operations only. The specification's 35% D7, 20% D30 and 25% contributor targets are hypotheses. Require comparable impact-only cohorts before judging incremental value.

## Acceptance gates and actual checks

| Required before automation | Passing evidence still needed |
|---|---|
| Unit and policy | Exact pence and integer arithmetic, cap boundaries, replay under new event IDs, version transitions, no XP spend, no sentiment preference, no demo eligibility |
| Isolated PostgreSQL | Owner B cannot read A, anonymous mint and forged roles denied. Two spends against one balance or last item yield one success. Concurrent final slots and parent-budget races stay funded. Grant failure rolls back every write. |
| Integration | Reject self and circular invites, race two referrers, replay both credits once, honour withdrawal before and after approval. Test worker restart, reordered callbacks, timeout, exhausted inventory and single compensation. |
| Privacy and UX | Inspect logs and exports, revoke permissions, exercise independent appeal, test keyboard and screen reader, both themes, empty, pending and failure states. Essential journeys remain usable with flags off. |
| Staging and recovery | Reconcile to zero unexplained differences. Rehearse default-off server flags, pause new commitments and redemptions, preserve balances and pending obligations, communicate delays, drain safely and prove backward-compatible rollback. Require security, operations and founder sign-off. |

**Executed locally.** Git branch, revision and status checks, file inventory, text searches and source review covered the documents, migrations, clients, workers and tests above. The following test selection ran with verbose output filtered for results and warnings.

```sh
npm test -- tests/components/growth.test.tsx tests/components/administration.test.tsx tests/components/partner-services.test.tsx tests/components/demo-isolation.test.tsx tests/components/community.test.tsx tests/components/my-home.test.tsx tests/integration/community.test.ts tests/unit/commerce-payment-provider.test.ts tests/unit/mobile-store.test.ts tests/unit/partner-events.test.ts --reporter=verbose
```

Exit 0, 42 passed across 10 files in 1.65 seconds. Ten localStorage warnings were observed. These are adjacent regressions with mocks and fixtures. Inspected infra/tests growth, commercial, partners and community scripts without running them. No rewards implementation, database RLS, live payment, provider, browser, accessibility, concurrency or production security validation was performed. No install, migration, service activation or deployment.

## Approval requested before further work

Record RG-01 as local reconciliation delivered, global traceability pending. Leave automation disabled and RG-02 pending. Confirm architecture authority, manual funding source, benefit supplier, terms, safety, privacy retention, accounting and legal review, independent reviewer and stop thresholds. Separately approve R2 capacity, caps, expiry, cost backing and cohort design before implementation. Next rewards deliverable upon approval is RG-02 only. No master records changed.
