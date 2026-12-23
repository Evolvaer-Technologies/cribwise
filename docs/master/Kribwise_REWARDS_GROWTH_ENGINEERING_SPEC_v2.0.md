# Kribwise Rewards and Growth — Engineering Specification v2.0

**Status:** Proposed, 23 December 2026 | **Workstream:** WS-13 | **Release:** R2 / P1 automation; capped manual experiments before R1b.

## 1. Purpose and traceability
Extend PRD-75–79, ADR-011–013 and the Community/Living specifications. Retain existing KW and sprint identifiers; RG identifiers below are specification references, not a parallel authoritative backlog. Discover, Community and Living must remain useful without rewards. Do not gate public-launch essentials on this module. Existing repository has not been inspected for this revision.

## 2. Product rules
KribPoints are non-transferable, non-purchasable promotional points, not money, cash equivalents or withdrawable balances. Reputation XP is a separate recognition system; it cannot be spent and does not prove accuracy. Impact is measured from genuine deduplicated activity, never purchased or fabricated. Missions target information gaps. Move Together rewards qualified referrals. Ambassadors support local acquisition. Perks provide optional partner benefits. All terms, caps, eligibility, disclosures and expiry rules must be published before a pilot; no retroactive adverse changes without review. Initially no points expiry is proposed; review outstanding commitments before scaling.

## 3. Proposed award catalogue
| Action | Points | Qualification |
|---|---:|---|
| Onboarding | 25 | Once, after genuine activation; no signup-only payout |
| First meaningful comparison | 50 | Distinct genuine journey, once per account |
| Neighbourhood observation | 50 | Eligible, accepted, distinct |
| Viewing report | 150 | Approved neutral structured research, subject to legal review |
| Actual cost contribution | 100 | Voluntary, redacted, eligible observation |
| Accepted correction | 75 | Material, nonduplicate correction |
| Helpful answer | 25 | Moderated, distinct helpful contribution, not vote count alone |
| Transport observation | 50 | Dated, relevant, accepted |
| Qualified referral | 200 each | Distinct accounts; qualifying activity; review |
| Post-move research | 200 | Eligible completed research task |
| Mission | 100–500 | Published criteria and reserved budget |

Hypotheses, not approved entitlements. Start with only comparison, referral and neutral research missions. No incentives for public reviews until legal/platform compliance is confirmed. Never reward positive sentiment, require publication, suppress criticism or buy ratings. Disclose incentives wherever eligible incentivised material is displayed. One award per underlying activity unless a campaign explicitly permits stacking. Proposed initial caps: 500 points/day and 2,000/month per account, five qualified referrals/month; campaign caps and review apply. No automatic approval based on popularity.

## 4. Redemption catalogue
| Benefit | Points | Reference retail price |
|---|---:|---:|
| Five extra AI explanations | 100 | Not separately priced |
| Property report | 400 | £3.99 |
| Tenancy report | 400 | £3.99 |
| Individual 30-day Move Pass | 1,000 | £9.99 |
| Household 30-day Move Pass | 1,500 | £14.99 |
| £5 partner voucher | 2,000 | £5 |
| £10 partner voucher | 4,000 | £10 |

Proposed quantities/prices; unavailable products must not appear redeemable. Passes non-renewing. No auto billing or stacking of overlapping entitlements without explicit policy. Voucher redemption only with funded inventory and verified partner terms. Retail value is not marginal fulfilment cost. No conversion promise between points and pounds.

## 5. Reputation and impact
Proposed XP thresholds: New Explorer 0, Local Explorer 250, Neighbourhood Explorer 1,000, Trusted Contributor 2,000, Housing Champion 5,000, Community Ambassador 10,000 plus human approval. XP awards separately configured, initially one XP per approved participation point excluding referrals/onboarding and commercial activity. Rename Trusted Contributor if users mistake it for verified factual authority. No privileged moderation rights from XP. Category-specific evidence quality and independent corroboration remain separate. Impact uses existing community event/rollup service: reach, helpfulness, accepted observations and actual downstream use; no claims of savings without outcome evidence. Withdrawal invalidates affected attribution and evidence as appropriate.

## 6. Missions and ambassadors
Mission fields: geographic scope, gap category, neutral research question, eligibility, evidence requirements, opening/closing dates, maximum submissions, reward, budget, moderation owner, consent notice and status. Rank gaps using demand, coverage, freshness, uncertainty and cost; human approval before publishing. Reserve maximum funded reward before publication; atomic claim slots with expiry; review submissions against published criteria, allow appeal; release unused reservations. Example Chester evening transport research, 200 points; voluntary redacted energy expenditure, 300 points. No exact home address or unredacted bills required. Avoid dangerous visits or intrusive data collection. Ambassadors recruited through local, student and shift-worker networks; written deliverables, disclosures, safety and appropriate employment/contractor arrangements. £20/month is a pilot allowance, not a wage assumption; do not require labour at an unlawful rate.

## 7. Referral lifecycle
Opaque random referral code, explicit attribution window (proposed 30 days), first eligible referrer wins, no public email/address disclosure. Invite link -> registration -> activation -> qualification -> pending review -> approved award or rejected with reason. Proposed seven-day review hold after qualification. Genuine comparison, household decision or approved contribution qualifies; login alone does not. Unique referee and campaign qualification, no self-referral or reciprocal farming. No contact uploads, unsolicited automated messages or rewards for spam. Referrer sees status, not referee private activity. Manual review for ambiguous abuse; shared household/network alone is not proof of fraud.

## 8. Data model and access
Logical names; preserve cribwise_ prefix and reuse existing tables. UUID primary keys, timestamptz audit fields, foreign keys, integer points and GBP minor units, constrained status enums, versioned policies.
| Entity | Core fields / constraints |
|---|---|
| reward_accounts | user_id unique, status, created_at; owner read only |
| reward_rules | action, version, points, cap, eligibility, effective dates; approved admin writes |
| reward_qualifications | account, source_event, rule_version, status, reason; unique account/source/action |
| reward_ledger | account, signed delta, qualification/redemption reference, idempotency key unique, reversal_of, created_at; append-only |
| reputation_ledger | separate XP entries, source, version, reversal; no spend |
| reward_catalogue | benefit, points_price, stock, cost ceiling, active dates, terms_version |
| reward_redemptions | account, benefit, cost, status, request_key, entitlement_ref, reserved_cost |
| referral_codes | owner, opaque code unique, status |
| referral_qualifications | referrer, referee, campaign, status, source; unique referee/campaign |
| missions | scope, criteria_version, slots, budget, reward, dates, status |
| mission_submissions | mission, user, eligible observation ref, status, reviewer; unique qualifying submission |
| campaign_budgets | ceiling_minor, committed_minor, spent_minor, currency, version |
| reward_reviews | target, reason, decision, actor, appeal, audit timestamp |

Owner reads own ledger and redemptions; public reads only active catalogue/mission summaries. No browser writes to ledger, XP, qualification or budget. Server derives actor from session, reauthorises source and current eligibility. Admin role scoped, MFA and audit; service credentials server only. No partner access to private financial or household data. Deletion and retention policy must preserve only necessary financial/audit records with appropriate pseudonymisation and lawful basis.

## 9. Transaction and event contracts
Use existing PostgreSQL outbox; no separate broker initially. Event envelope: event_id, type, schema_version, occurred_at, actor_ref, subject_ref, origin, correlation_id. Reject demo/test origin for production awards. Candidate events: comparison.completed, observation.accepted, observation.withdrawn, community.answer.approved, referral.qualified, mission.approved, reward.granted, reward.redeemed, reward.reversed. Minimal references, no raw private content. At-least-once delivery; idempotent consumers and unique qualification keys. Recheck source permission/status/version at execution. Retry bounded, dead-letter review, reconciliation.

Award state pending -> approved or rejected; approved -> reversed via compensating entry. Pending is not spendable. Award transaction locks account, validates cap and source, inserts ledger and outbox atomically. Balance = sum posted deltas; cached balance only if transactionally maintained and reconciled. Redemption locks account and stock/budget in consistent order, checks balance, reserves benefit, posts debit and creates entitlement atomically for internal benefits. External fulfilment uses durable pending state and idempotent provider reference; failed fulfilment releases stock and posts linked compensating credit. Never retry external issuance blindly. Fraud reversal must not silently create negative spendable balance; freeze further redemption and review already consumed benefits separately. No automatic debt collection. Audit every manual adjustment with reason and approval.

## 10. API and UI
GET /api/rewards/summary, /ledger (cursor pagination), /catalogue; POST /redeem (benefit_id, idempotency_key); GET /api/referrals/me; GET /api/missions; POST /api/missions/:id/claim and /submit; POST /api/rewards/reviews/:id/appeal. Use existing server actions if suitable. Return typed errors for insufficient points, unavailable stock, ineligible, duplicate, review pending and budget exhausted. Never accept client-calculated award or price. Rate limit and validate body size. Routes /rewards, /community/missions, /profile/impact; reuse existing navigation and blue #304FFE, charcoal #12121B, yellow #FFDA51, light/dark themes. Dashboard shows available/pending points, history, catalogue, terms, XP separately and real impact. Empty states must not seed fake activity. Accessible keyboard and screen-reader status updates.

## 11. Pilot economics and controls
£500 three-month cap within existing £8,000 scenario, not additional: £300 ambassador allowances, £100 targeted research bounties, £50 vouchers, £25 premium marginal fulfilment, £25 contingency. First 100 qualifying founding members may receive a badge and free Move Pass only when entitlement exists and actual marginal cost fits budget; otherwise cap cohort or seek approval. £25/100 = £0.25 maximum average marginal pass cost if all 100 redeem and no other premium benefit uses allocation. Reserve worst-case funded commitment, not expected redemption alone. Example 100 acquired, 60 activated, four submissions each, 75% accepted = 180 accepted; £5/acquired, £8.33/activated, £2.78/accepted. Incentive-only, excludes engineering/moderation. Track issued/pending/redeemed/reversed points, actual and committed GBP, marginal AI/report cost, outstanding benefits, abuse losses and staff time. No paid reward campaign when committed + spent exceeds approved ceiling. Partner-funded offers tracked separately; do not count voucher face value as revenue. Legal/accounting review of promotions, consumer terms, incentivised reviews, tax, data protection and ambassador arrangements before launch; no legal verification performed here.

## 12. Experiments and growth
Start Chester; first 100 founder-led, then Liverpool and Greater Manchester only after quality/retention and moderation capacity gates. Test impact-only recognition versus capped rewards with comparable cohorts; predefine eligibility, window and outcomes; avoid claiming causal results from self-selected cohorts. Measure activation, D7/D30, accepted contribution rate, cost per accepted observation, referral qualification, fraud rate, moderation time, unrewarded meaningful activity and post-incentive retention. Exclude bots, staff tests and demos. Proposed 35% D7, 20% D30, 25% contributor rate are hypotheses. 100-user pilot is directional, not powered proof. Stop if budget exhausted, abuse or moderation burden exceeds capacity, or incentives fail to improve useful behaviour. Avoid leaderboards that expose sensitive location/activity or encourage spam.

## 13. Acceptance and release gates
Unit: integer ledger arithmetic, caps, policy versions, duplicate events, XP separation, reversals, expiry and exact cost reservations. DB: two concurrent redemptions cannot overspend; duplicate webhook/job cannot issue twice; owner A cannot read B; browser cannot mint points; budget cannot go negative; atomic rollback. Integration: withdrawn source, revoked permission, provider timeout, retry, stock exhaustion, compensation, referral farming, mission slot race. Browser: keyboard, screen reader, light/dark, pending/empty/error states, no fake counts. Privacy: no private expense details in event logs or partner analytics. Release flags default off; manual pilot only after approved terms/budget; automated R2 after staging and reconciliation. Kill switch pauses new awards/redemptions without deleting balances; communicate fulfilment obligations and resolve pending items. No production migrations or tests executed for this specification.

## 14. Modular tasks
| ID | Deliverable | Dependency |
|---|---|---|
| RG-01 | Read-only reconciliation and pilot rules | S1-01 |
| RG-02 | Manual pilot register, budget and terms | RG-01, approval |
| RG-03 | Shared event and qualification contracts | outbox, CE-09 |
| RG-04 | Points ledger and RLS | RG-03 |
| RG-05 | Award rules, caps and reversals | RG-04 |
| RG-06 | Separate XP and recognition | RG-03 |
| RG-07 | Catalogue and atomic redemption | RG-04, entitlements |
| RG-08 | Referral qualification | RG-05, auth |
| RG-09 | Mission budget and submissions | RG-05, CE-08 |
| RG-10 | Rewards UI and impact integration | RG-06–09, CE-10 |
| RG-11 | Admin review, appeals and fraud controls | RG-04–09 |
| RG-12 | Experiments and commercial analytics | RG-02, analytics |
| RG-13 | Security, concurrency and release gate | RG-03–12 |

No dedicated automation capacity in the current 300-hour core delivery plan. Manual pilot can use nontechnical founder time; engineering automation needs bottom-up estimate and explicit R2 capacity approval. Do not displace public-launch essentials silently.

## 15. Codex prompt — RG-01
Read AGENTS.md, PRD v2.0, Architecture v2.0, Community and Living specifications, this document, master backlog and existing audit. Inspect current auth, event infrastructure, impact, referral links, entitlement/payment code, migrations, RLS, admin and analytics. Map RG-01–13 to authoritative KW/sprint IDs and PRD-75–79; identify reuse, gaps, dependencies, legal/operational blockers and bottom-up estimates. Propose minimal manual pilot and automated R2 sequence, budget controls and acceptance tests. Write docs/specifications/rewards-reconciliation.md and propose traceability/dependency updates. Record branch/commit and actual checks. No app changes, installs, migrations, external calls or deployment. Stop for approval. S1-01 remains the first global reconciliation task.

## 16. Next deliverable
Retention Infrastructure Specification: monitoring, reminders, notification preferences, delivery, impact events, cohort measurement and failure handling. Then Local Commerce, consolidated backlog, commercial model and founder presentation. All proposed decisions remain subject to approval and live repository reconciliation.
