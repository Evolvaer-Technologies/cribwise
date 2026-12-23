# LC-01 · Local Commerce reconciliation

23 December 2026 · R0 review · main at 8bfefde with local planning drafts

**Recommendation — hold public redemption.** Keep the current referral placements intact. Authorise a single Chester merchant rehearsal only after written terms and identity approval. Estimate 35 core engineering hours including reconciliation plus 8 shared validation hours. The 15-hour allocation leaves a 20-hour core gap. No confirmed merchant, live offer or approved commercial agreement was evidenced.

## Baseline and scope

Reviewed [AGENTS](../../AGENTS.md), [PRD v2](../master/Kribwise_PRODUCT_REQUIREMENTS_v2.0.md), [v2 architecture amendment](../master/strategy-v2/TECHNICAL_ARCHITECTURE.md) alongside [D03 v1](../master/Kribwise_TECHNICAL_ARCHITECTURE_v1.0.md), [Living](../master/Kribwise_LIVING_ENGINEERING_SPEC_v2.0.md), [Rewards](../master/Kribwise_REWARDS_GROWTH_ENGINEERING_SPEC_v2.0.md), [Retention](../master/Kribwise_RETENTION_INFRASTRUCTURE_SPEC_v2.0.md), [Local Commerce](../master/Kribwise_LOCAL_COMMERCE_ENGINEERING_SPEC_v2.0.md), [D04](../master/Kribwise_MASTER_BACKLOG_v1.0.md), [v2 crosswalk](../master/strategy-v2/MASTER_BACKLOG.md), [dependency matrix](../master/DEPENDENCY_MATRIX.md) and [technical audit](../audits/kribwise-technical-audit.md). Confirm the authoritative D03 v2 and ADR-013 before schema approval. Only the amendment and older standalone architecture were located.

Initial git status showed no tracked modifications. AGENTS, the specifications, strategy-v2, matrix, MVP scope, S1-02 and earlier reconciliation reports were local untracked inputs. The commit alone omits these drafts. This report proposes master changes without editing those files.

## Repository evidence and implementation status

Migration references below are under infra/migrations. The [partner operations guide](../architecture/partner-ecosystem.md) describes the original KW-2001–2012 boundaries.

| Evidence | Reuse | Missing or restricted |
|---|---|---|
| apps/web/app/account-session.tsx, 046_business_rbac_onboarding.sql, 067_partner_catalogue.sql | Supabase identity, account isolation and authenticated non-anonymous eligibility. 067 enables RLS and revokes application access to the private schema. | Employer organisation roles do not confer merchant authority. No scoped local verifier membership identified. Public browsing needs a separate safe projection. |
| 067 cribwise_partners.partners, offers, protect_catalogue and eligible, infra/review/partner-operations.sql | Trusted registration, reviewed host, approval expiry, versioned services and withdrawal. | Host is required and unique. Services are removals, storage or cleaning, placement is housing/moving and commission_pence must be positive. No local area, free merchant benefit, code capacity or public Living context. Never invent a host or commission. |
| apps/web/app/partners/services.tsx and services.css, apps/web/app/my-home/page.tsx | PartnerServices and PartnerPrivacy provide disclosure, direct versus attributed choice, feedback and withdrawal. Reuse Living navigation and design tokens. | No /living/offers or owner redemption history identified. Existing placement flag NEXT_PUBLIC_PARTNERS_ENABLED cannot authorise new server operations. |
| 068_partner_referrals.sql, 069_partner_commissions.sql, apps/web/app/api/partners/events/route.ts | Opt-in digest-based referral matching, signed timestamped callbacks, bounded input, conversion dedupe, commission reversal. KRIBWISE_PARTNER_EVENTS_ENABLED gates callbacks. | Outbound kw_ref is an attribution token. It cannot reserve stock or confirm in-person use. A signed event identifies a sender. Independent purchase reconciliation still needs evidence. |
| 070_partner_quality.sql, infra/review/partner-pilot.sql, infra/workers/schedule-partner-retention.sql | Feedback, restricted referral reporting, suppression patterns and retention operations. | Existing report counts referrals, conversions and reversals. Add separate claim cohorts, private disputes, deletion rules and merchant-safe aggregates. |
| apps/web/app/(administration)/admin/page.tsx, 081, 082, 090_ops_commercial.sql, 091–093 | KRIBWISE_ADMIN_ENABLED, authenticated subject and AAL2 checks, expiring permissions, audit, partner suspension and withdrawal. | Extend restricted operator actions for local review and pause. Verify effective grants and audit coverage. Never expose the operations console to merchants. |
| 044_commercial_infrastructure.sql, 008, 041–043, 094–096 | Central capability checks, entitlements and verified payment processing, durable jobs, notification preferences and consented analytics. | No pilot billing needed. Require RI-02/03 shared outbox and replay, RI-04/09 for optional messages. Analytics cannot be the claim ledger. No provider or production configuration verified. |

Searches across apps, packages and infra found no dedicated local_businesses or offer_redemptions implementation. Treat LC-02–13 as proposed. Existing partner tooling supplies partial dependencies.

## Proposed master traceability and effort

Retain D04 PRD-50 and its S11 partner work. Add the P0 resident journey to PRD-71 and keep P1 PRD-78 for merchant attribution and expansion. LC labels describe acceptance gaps within existing work. The KW references below are related delivery anchors, with no new ticket or sprint assignments. No dedicated legacy merchant redemption ticket was located.

| Spec | PRD | Existing sprint and KW anchors | Dependency and incremental work | Hours |
|---|---|---|---|---:|
| LC-01 | 50, 71, 78 | S1-01, S1-02, S11 KW-2001–2012 | Local reconciliation delivered, foundation approval pending | 2 |
| LC-02 | 71, 78 | S11 KW-2001, KW-2011–2012 | LC-01 → pilot register, terms and approval checklist support | 1 |
| LC-03 | 71 | S11 KW-2001–2003, S1 KW-101–108 | LC-02 and identity/RLS → business extensions, versions, policies and generated contracts | 5 |
| LC-04 | 71 | S11 KW-2001–2002, KW-2010, S13 KW-2202/2214/2217 | LC-03 → restricted curation, approval, pause and audit | 3 |
| LC-05 | 71 | S11 KW-2003–2005, KW-2103 Living dependency | LC-03/04 → area browse, terms, claim status and history | 5 |
| LC-06 | 71 | S11 KW-2002/2006–2008 adjacent | LC-03 → capacity, issuance, rotation and single confirmation | 9 |
| LC-07 | 71, 78 | S11 KW-2009–2011, S13 KW-2209/2214 | LC-06 → verifier scope, revocation and complaint handling | 6 |
| LC-08 | 71, 78 | S10 KW-1601–1618, S11 KW-2006–2009 | LC-06 and RI-02/03 → events, expiry and reconciliation | 4 |
| LC-09 | 71, 78 | S13 KW-2218, S14 KW-2401–2424, S11 KW-2011 | LC-02–08 → isolated release rehearsal and regression gates | 8 shared |
| LC-10 | 78 | S11 KW-2009–2011 | LC-09 and pilot evidence → portal and suppressed reporting | R2/R3 |
| LC-11 | 50, 78 | S11 KW-1701–1715, KW-2004–2005, S13 KW-2214 | LC-10, contracts and paid-service approval → billing and campaigns | R3 |
| LC-12 | 75, 78 | S11 KW-2006–2008, KW-2011 | LC-08/09, RG-07/13 and provider approval → affiliate and funded rewards | R3 |
| LC-13 | 78, 79 | S11 KW-2012, S15 KW-2301–2309/2315 | LC-09 and validated cohorts → experiments and regional expansion | R3 |

**Capacity comparison.** Against 2 reconciliation + 3 schema/curation + 3 browse + 5 claims/verification + 2 integration, allow 2 + 9 + 5 + 15 + 4 = **35 core**, or **43 including shared QA**. Forward estimate after LC-01 is 41 including QA. Estimates assume a working shared outbox, existing verified-host business, manual operator tooling, one offer type and no provider integration. Exclude merchant recruitment, qualified review, ongoing support, later portal and billing. Missing shared foundations or merchants without verified hosts require re-estimation. Confirm QA capacity separately and count shared RI work once.

**Dependency matrix proposal.** Confirm S1-01 and S1-02 before implementation. Sequence LC-02 → LC-03 → LC-04/05 and LC-06 → LC-07/08 → LC-09. Design membership and event contracts with LC-03 before any claim endpoint opens. Connect Living through navigation only. Preserve KW-2103 without assigning a new sprint. RI owns job delivery and preferences. RG owns future points liability. Keep promotional sends disabled unless RI-09 passes. No dependence on R3 billing for R1b.

## Proposed contracts and boundaries

Use additive structures under cribwise_partners with UUID primary and foreign keys, UTC timestamps, half-open validity intervals, GBP integer pence and explicit status constraints. Preserve legacy offers and referral records. No executable schema is proposed here.

| Logical entity | Required fields and invariants |
|---|---|
| local_businesses | Unique existing partner_id, public name, approved category, public contact, selected area reference, verification state, expiry and suspension. Separate restricted evidence reference and authorised contact. Reuse partner approval as a prerequisite. |
| business_members | Unique business and authenticated user pair, verifier role, granted_by, valid_from, expires_at, revoked_at. Operator-managed with recorded history. |
| local_offers | Business, status, current_version_id belonging to this offer, capacity, reserved and consumed counts, sponsor and funding type. Nonnegative counts, reserved + consumed ≤ capacity. |
| offer_versions | Unique offer and version, title, source, benefit and amount if applicable, eligibility, exclusions, terms, instructions, area, validity, disclosure, merchant confirmation, reviewer and approval time. Freeze published rows. No fallback to superseded terms. |
| offer_redemptions | Owner, offer and matching version, unique code_digest, issued/redeemed/expired/revoked state, issue/expiry/confirmation times, scoped request key and fingerprint, verifying membership and minimal receipt. Never store raw code. |
| commerce_events and commerce_reports | Unique event ID and semantic key, origin, type, offer/version, opaque claim reference where essential and timestamp. Reports keep reporter, reason, case status, assignee and decision private. |
| Later campaigns and billing | Business, authorised placement, dates, spend ceiling, approval, external plan reference and verified billing state. Keep campaign spend separate from ranking and referral commissions. |

**Public and resident APIs.** Proposed /living/offers in Kribwise Perks links from /my-home. GET /api/offers with validated area, category and bounded cursor and GET /api/offers/:id return only approved active public fields. User selects area without GPS or inferred residence. Show terms and sponsorship before sign-in or claim. POST /api/offers/:id/redeem issues a claim using versionId and idempotencyKey. GET /api/offers/claims returns owner history without secrets. POST /api/offers/:id/report opens a restricted case. Preserve existing routes, themes, keyboard focus and accessible empty, loading and error states.

**Authority.** Derive identity from validated sessions. Reject anonymous claims. Default-deny RLS and direct table writes, restrict server procedures and review security-definer search paths and grants. Never derive rights from editable profiles, client business IDs, group membership or billing plans. Operators verify trading authority, territory, fulfilment and terms privately. Require merchant confirmation and authorised AAL2 publication with audit. Identity checks imply no quality endorsement.

**Merchant APIs.** POST /api/partner/redemptions/verify and /confirm require a currently authorised verifier for the exact issuer. Verify is read-only and returns only validity, benefit and minimal reference. Confirmation requires a fresh check and scoped idempotency key. Deny cross-business lookups, enumeration, revoked sessions and stale roles even after prior verification. Rate-limit by account, business and network, bound inputs, protect cookie writes against CSRF and use generic inaccessible responses. Do not expose identity, contact, claim history, home, expenses, tenancy, comparison, community or group data. No tracking pixels or raw codes in URLs, logs, analytics, previews or caches.

## Transaction and recovery requirements

1. **Issue.** Authenticate, bind request key to owner and payload, lock business, offer and owner-limit records in consistent order. Recheck active approval, version, server time, eligibility and stock. Proposed pilot limit one claim per owner per offer across versions. Create a high-entropy opaque code using a server CSPRNG, store only its digest, reserve one slot and write issued state plus outbox atomically. Expiry cannot exceed the approved window. Roll back every change on failure.
2. **Recover.** Return the code once over a private no-store response. Replay returns the original claim ID, expiry and status without a second slot. Reject same key with a different payload. On lost response, explicit owner-authenticated rotation atomically invalidates the prior digest and returns one new code on the same live reservation with unchanged expiry. Never reconstruct a code from a digest.
3. **Confirm.** Lock in the same order including current membership and claim. Revalidate revocation, offer ownership, pinned terms, digest, fulfilment policy, issued state and expiry against database time. Atomically move one reserved slot to consumed, record verifier and receipt and emit one redemption. Retry returns the same authorised receipt. Concurrent expiry, rotation, suspension or confirmation must have one winning transition.
4. **Expire or revoke.** A conditional issued-only transition releases capacity once. Check expiry synchronously even if the worker lags. Pause new issue immediately on complaint or withdrawal. Preserve agreed terms for outstanding claims, block unsafe verification and route exceptions to support under written honour or replacement terms. A redeemed claim stays terminal. Record corrections as linked audited events.
5. **Recover workers.** Use the RI transactional outbox for publication, pause, issue, redemption, expiry, revocation and reports. Deduplicate by claim transition or offer version and action. Bound retries, inspect dead letters and reconcile slot counts against states and receipts before replay. A pause stops new commitments while preserving support, owner access and obligations.

## Attribution, risk and commercial approval

- Maintain distinct eligible unique views, outbound clicks, claims issued, merchant-confirmed redemptions and independently verified purchases. For a closed issuance cohort report unique confirmed claims divided by all issued claims with counts and period. Show unavailable for zero denominator. Disclose revocations and reversals separately. A claim or redemption proves neither a sale, savings nor incremental acquisition.
- Allow only trusted production origins. Exclude samples, seeds, demos, bots, staff tests, unknown origins and replay. Keep consented analytics separate from operational receipts. Never join across merchants or export individual activity. Propose suppression below ten distinct participants per cell with complementary suppression and protection against differencing. Withhold small pilot breakdowns entirely. Approve deletion, audit retention and complaint access before collection.
- Label sponsorship, advertiser, commission relationship and material conditions on card and detail before action. Keep direct, untracked choice where applicable. Use separate placement and deterministic non-commercial ordering. No bid, commission or redemption data enters housing scoring, evidence, Compare or AI recommendations. Keep promotional notifications opt-in with quiet hours, withdrawal rechecks and separate transactional updates.
- Require written fulfilment responsibility, verified reference prices, clear restrictions, dates, capacity, complaints, remedies and withdrawal procedures. Pause misleading or unavailable offers. Obtain qualified review of promotions, advertising, privacy, marketing and applicable consumer terms before launch. No legal clearance was verified. Exclude regulated products, tenancy-linked purchases, cashback, checkout and automatic subscriptions.
- Keep the founding pilot free. £19/£49 plans and campaigns from £99 are hypotheses only. No revenue recognition from code issuance or assumed commissions. Future performance pricing needs approved attribution windows, provider evidence and reconciled reversals. Future RG benefits require reserved inventory and budget before debit and compensation on definitive failure.

## Smallest release and acceptance gates

Within 15 hours, the first five rows total 16 core hours. Limit work after approval to LC-01–04 and a four-hour private browse prototype. No public claim controls or launch credit. For full R1b, restrict scope to Chester, one verified merchant with a real fixed benefit, one area/category, manual curation, one account-bound code per offer, online staff confirmation, history, reports and named support. No merchant portal, payment, outbound campaign or reward automation. A one-merchant start requires founder acceptance of reduced coverage.

| Gate | Required passing evidence |
|---|---|
| Commercial readiness | Signed terms, checked identity and staff authority, demonstrable fulfilment, tested pause, published exclusions, trained staff and named complaint owner. No synthetic fallback. |
| Access | Anonymous sees only current approved terms. Test owner A/B, unrelated and revoked staff, operator and worker through API, SQL, cache and stale sessions. Confirm no user data in merchant responses or logs. |
| Race and recovery | Contest the final slot, retry a lost response, rotate against confirmation, revoke staff after verify, race expiry with two confirms, crash before and after commit. One outcome, receipt and event, no negative or stranded stock. |
| Integrity | Reject stale terms, invalid codes and revoked access. Verify unchanged organic rankings with sponsorship switched, no claims counted as purchases, consent withdrawal, demo exclusion and small-cohort suppression. |
| Experience | Screen reader, keyboard, mobile, both themes, visible sponsorship and expiry, history, errors, report and complaint resolution. Test an authorised end-to-end staff rehearsal in isolation. |
| Operations | Server gates default off. Rehearse stopping publication and issuance, reconciling existing obligations, restoring a compatible client and replaying jobs without duplicate receipts. No production rollout until sign-off. |

Pilot goals from §14 remain unverified targets — 20 business approaches, five approved partners, 100 genuine platform beta users, 20 confirmed redemptions, three merchant interviews and one willingness-to-pay test. Measure fulfilment failures, complaints, support and sales time, repeat demand and contribution margin before expansion. No live outreach performed.

## Actual verification and decisions

Inspected git status, branch and revision, file inventory, source searches, SQL policies, operator statements and tests. Ran the following local selection with verbose output filtered for outcomes and warnings.

```sh
npm test -- tests/components/partner-services.test.tsx tests/unit/partner-events.test.ts tests/components/administration.test.tsx tests/components/demo-isolation.test.tsx tests/components/my-home.test.tsx tests/unit/commerce-payment-provider.test.ts --reporter=verbose
```

Exit 0. **26 tests passed in six files in 1.17 seconds**, with six Node localStorage warnings. Coverage includes disclosure, consent withdrawal, destination rejection, stale or altered callbacks, duplicate handling and reversals. These are adjacent fixture-based tests. infra/tests/partners.mjs was inspected only. No isolated SQL, merchant RLS, redemption concurrency, browser accessibility, live partner, payment or production security checks were executed. No installation, migration, application change or deployment.

Record LC-01 as locally reconciled and LC-02 pending. Approval required for architecture authority, Chester scope, merchant selection and written terms, staff controls, one-claim and expiry policy, remedies, retention and disclosure rules, support ownership, additional engineering capacity and shared QA. Next task after approval is LC-02 only. Master files remain unchanged.
