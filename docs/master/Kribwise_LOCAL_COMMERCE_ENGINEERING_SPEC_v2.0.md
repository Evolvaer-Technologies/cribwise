# Kribwise Local Commerce — Engineering Specification v2.0

Status: proposed, 23 December 2026. Basis: Master PRD v2.0 (PRD-71, 78), Technical Architecture v2.0 (ADR-013), Rewards and Retention specifications. R1b curated offers; R2/R3 automation conditional on pilot. Preserve original KW identifiers and existing cribwise_ prefix. No repository or provider verification performed.

## 1. Product and scope
Kribwise Local is a working internal name; Kribwise Perks is the resident-facing experience within Living. Discover may show optional moving services; Community may display clearly labelled commercial content separately from organic evidence. Core housing rankings never depend on commission. Launch with manually approved business profiles, real offers, terms, expiry, area filtering, authenticated redemption and operator review. No marketplace checkout, cashback, payment settlement, automatic subscriptions or self-service partner onboarding at launch.

## 2. Customers and acquisition
Residents: students, international arrivals, shift workers, professionals, families, sharers and existing tenants. Partners: cafes, restaurants, grocers, gyms, furniture shops, cleaners, removals, storage, broadband and other household services. Regulated services require separate compliance review before inclusion. Chester first; Liverpool and Greater Manchester conditional on demand. Business founder approaches 20 businesses, aims for five approved offer partners, interviews owners on acquisition costs and redemption friction. No partner is confirmed. Recruit through direct outreach, local business networks and resident requests; no unsolicited bulk messaging. Offer a time-limited free pilot, agree written terms, test staff redemption, collect feedback, then test willingness to pay.

## 3. Commercial hypotheses
Founding Partner: free pilot, one verified offer. Starter £19/month: basic profile and offer. Growth £49/month: multiple offers and aggregate analytics. Campaign from £99: clearly labelled placement with agreed duration. Performance pricing negotiated only with reliable attribution. Prices are hypotheses, not live offers; tax treatment, cancellation, billing and contractual obligations require review. No paid ranking in housing recommendations. Example 20 Starter partners × £19 plus 100 attributable conversions × £3 = £680 gross monthly; commissions are separate hypothetical agreements, not assumed on all redemptions. Excludes VAT, refunds, sales, support and fulfilment. Avoid double counting with existing referral revenue model.

## 4. Resident experience
/living/offers lists approved current offers by user-selected area and category; show merchant, benefit, eligibility, dates, exclusions, redemption instructions, sponsorship and source. No forced location permission or inferred home address. Offer detail shows full terms before claim; claim requires sign-in. Display code privately, expiry and status; explain claim is not purchase or proof of savings. Merchant fulfils at point of sale. Show redemption history; allow report inaccurate offer. Expired/withdrawn offers cannot issue new codes. Accessible empty, loading, error and no-offer states. No fake offers in production.

## 5. Partner and operator journey
Verify trading identity, contact authority, premises or service area, offer accuracy and ability to fulfil. Record review evidence privately; do not equate identity check with quality endorsement. Staff creates draft, merchant confirms terms, authorised operator approves and publishes. Merchant staff receives scoped verification access for own offers only. Pause immediately on complaint or capacity exhaustion; honour existing commitments according to agreed terms and communicate changes. Later partner portal supports scoped staff roles, draft edits, approval queue, aggregate reports and billing. No access to private household, expense, tenancy, community or comparison records.

## 6. Logical data contracts
All IDs UUID; timestamps UTC; validity interval start inclusive/end exclusive; currency GBP and amounts integer pence where relevant. Tables below are proposals, not executable migrations.

| Entity | Required fields and constraints |
|---|---|
| local_businesses | id, public_name, category, public_contact, area_id, verification_status, status; private verification evidence separate |
| business_members | business_id, user_id, role, revoked_at; unique membership |
| local_offers | id, business_id, status, current_version_id, capacity, sponsorship flag |
| offer_versions | offer_id, version, title, benefit_type, terms, eligibility, starts_at, ends_at, redemption_method, approval; immutable published terms |
| offer_redemptions | id, offer_id, version_id, owner_id, code_digest, state, issued_at, expires_at, redeemed_at; unique digest; idempotency key scoped to owner |
| commerce_events | event_id, offer_id, event_type, occurred_at, origin, dedup_key; minimise personal identifiers |
| partner_campaigns | business_id, budget_pence, agreed dates, placement, approval; later |
| partner_billing | external billing reference, plan, status; later |
| commerce_reports | reporter, offer_id, reason, review_state; private |

Public projection exposes only approved active offers and public business fields. Owner-only claims; merchant sees only scoped verification result and minimum transaction reference. Operator access role-gated and audited. RLS and server authorisation both required. No client write to approval, redemption state, counters or billing.

## 7. API contracts
GET /api/offers?area=&category=&cursor= — paginated active public projection; no private location required.
GET /api/offers/:id — approved terms and version.
POST /api/offers/:id/redeem — authenticated claim issuance; request {versionId, idempotencyKey}; response {claimId, code, expiresAt, status}; reject stale terms, expired offer, capacity or eligibility failure. Use no-store and avoid logging code. If raw code is not recoverable, design explicit authenticated rotation/reissue with old code revoked; do not pretend a hash is reversible.
GET /api/offers/claims — owner history, no cross-user access.
POST /api/partner/redemptions/verify — authenticated scoped merchant; {code}; return minimal validity and benefit; rate limit.
POST /api/partner/redemptions/confirm — authenticated merchant, code and idempotency key; atomic single-use confirmation.
POST /api/offers/:id/report — authenticated report; moderation queue.
Operator create/approve/pause endpoints or existing server actions; role checks and audit. Standard errors 400 validation, 401 unauthenticated, 403 unauthorised, 404 inaccessible, 409 conflict, 429 limit. Avoid enumeration and raw internal errors.

## 8. Redemption state machine
issued → redeemed, expired or revoked. Redeemed is terminal; correction via audited compensating event, not silent rewrite. Generate cryptographically random opaque codes, store digest, scope to offer and version, rate-limit guesses. Claim transaction locks relevant capacity, checks validity and per-user limits, reserves one slot and writes outbox. Confirmation transaction checks current merchant membership, code validity, state and expiry; transitions once. Expiry/revocation releases unredeemed reservations once. Existing claims retain approved terms snapshot; withdrawal handling follows documented merchant agreement. Repeated request returns same outcome without extra reservation. Never count issued codes as purchases.

## 9. Events and integration
Use shared transactional outbox and origin markers. offer.published, offer.paused, offer.claim.issued, offer.redeemed, offer.claim.expired, offer.claim.revoked, offer.report.created. Only real authorised events feed analytics. Notifications honour marketing preferences and quiet hours; transactional claim updates separate. Rewards integration later: partner-funded benefit reserves inventory and budget before ledger debit, compensates on fulfilment failure. No automatic reward for purchase or positive review. No raw code, address or expense data in events.

## 10. Attribution and privacy
Distinguish eligible unique offer views, outbound clicks, issued claims, confirmed redemptions and independently verified purchases. A confirmed redemption is not necessarily a sale or incremental customer. Report redemption rate = confirmed claims / issued claims for a matured cohort; show counts and period. Merchant aggregates only, suppress small breakdowns (proposed threshold 10, not a guarantee of anonymity). No cross-business user tracking, sale of personal data, private financial targeting or unapproved third-party pixels. Affiliate links disclose commission; verify provider terms, attribution windows and consent requirements. Data retention and deletion schedule approved before pilot. Security logs redact codes and personal details.

## 11. Governance and commercial safeguards
Review UK consumer promotions, pricing claims, advertising disclosure, privacy and electronic marketing rules with qualified advice before launch. Verify savings claims and material exclusions; no misleading scarcity or invented reference prices. Provide complaint and withdrawal process, partner terms, clear responsibility for fulfilment. Do not offer regulated financial/insurance products without appropriate assessment. Avoid tenant fees or tying housing access to purchases. No paid placement in evidence or property rankings. Review accessibility and merchant staff usability.

## 12. Acceptance tests
- Anonymous sees only approved active offers; expired/draft/paused hidden.
- User A cannot read user B claims; merchant A cannot verify merchant B codes.
- Concurrent final-slot claims cannot exceed capacity; replay cannot double redeem.
- Stale version, expired code, revoked staff and invalid code rejected.
- Retry and worker crash do not duplicate events or release capacity twice.
- Marketing opt-out suppresses offers; private home data never appears in partner payloads.
- Synthetic events excluded from real analytics; claim not counted as purchase.
- Terms and sponsorship visible before claim; keyboard and mobile flows tested.
- Offer correction and complaint auditable; no secrets in logs.
- Existing comparison rankings unchanged by partner sponsorship.

## 13. Modular tasks and dependencies
| ID | Deliverable | Gate |
|---|---|---|
| LC-01 | Repository reconciliation and traceability | R0 |
| LC-02 | Partner pilot register, terms and approval checklist | R1b |
| LC-03 | Business/offer/version schema and RLS | R1b |
| LC-04 | Operator curation and publication workflow | R1b |
| LC-05 | Resident offer browse and detail | R1b |
| LC-06 | Atomic claim, capacity and redemption | R1b |
| LC-07 | Scoped merchant verification and complaints | R1b |
| LC-08 | Outbox, expiry and basic attribution | R1b |
| LC-09 | Security, privacy and accessibility release gate | R1b |
| LC-10 | Partner portal and aggregate analytics | R2/R3 |
| LC-11 | Billing and sponsored campaigns | R3 |
| LC-12 | Affiliate and reward fulfilment integration | R3 |
| LC-13 | Commercial experiments and regional expansion | R3 |

LC-01 before all; LC-02 and identity/RLS before LC-03; LC-03 before LC-04/05/06; LC-06 before LC-07/08; LC-09 before public launch. Reuse RI outbox and notification infrastructure, Living navigation, RG ledger later. Map to PRD-71/78, existing KW commercial/partner tasks; do not duplicate IDs. Proposed 15h core allocation: 2 reconciliation, 3 schema/curation, 3 browse, 5 claims/verification, 2 integration. Shared testing separately allocated. This is capacity, not effort estimate; secure redemption may require more. Manual operator workflows and narrow offer types first; if insufficient, increase approved capacity or delay release, not bypass security.

## 14. Pilot measurement and release gate
Targets: 20 business approaches, five approved partners, 100 genuine beta users across platform, 20 confirmed redemptions as exploratory target, three merchant feedback interviews and one willingness-to-pay test. Track offer coverage, claim-to-redemption, complaints, fulfilment failures, merchant retention, contribution margin and sales effort. No claim of incremental sales without appropriate evidence. Release only with real offers, written terms, tested redemption, privacy/security gates and support owner. Scale after evidence of repeat demand and manageable support burden.

## 15. Codex prompt LC-01
Read AGENTS.md, PRD v2, architecture v2, Living, Rewards and Retention specifications and master backlog. Inspect existing routes, auth, RLS, admin, events, entitlements, provider integrations and tests. Map LC-01–13 to original KW/sprint IDs, identify reusable components, propose schema/API boundaries, threat model and bottom-up estimates. Verify feasibility against 15h allocation; identify merchant and legal dependencies. Write docs/specifications/local-commerce-reconciliation.md and propose master traceability/dependency updates. Report file/symbol evidence, actual checks, blockers and approval decisions. Documentation only: no app changes, installs, migrations, live calls or deployment. Stop for approval.
