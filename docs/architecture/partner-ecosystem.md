# Kribwise UK partner pilot

## KW-2001 · Registration and approval

Apply 067–070 after 066. Load [operator statements](../../infra/review/partner-operations.sql)
in a trusted database session. They prepare commands without registering a live partner.
Direct table privileges are revoked for application roles. Use register_partner with the
display name and exact host. Review ownership, advertised service, terms, support route,
landing-page redirects, use of data, cancellation process and signing contact. Use
approve_partner with the returned UUID, a review record reference and future expiry.
Review references should identify restricted internal records without customer details.

## KW-2002 · Versioned services

Use publish_service with the reviewed host's relative path, start and end, fixed commission
in GBP pence and offer review reference. Only removals, storage and cleaning are supported.
Check the actual destination and copy before publishing. Never approve an embedded financial,
insurance or regulated service through a permitted category. Adding a new category requires
a separate policy review and schema change. Publish a new version for changes. After the
new version starts, expiry or withdrawal never revives an older version.

## KW-2003 · Eligibility

The only context inputs are housing and moving. Cleaning is moving-only. Both contexts
require active approval, current offer dates, a matching placement and an authenticated
non-anonymous account. Housing placements require a published feed. Moving placements
require an open programme in the employee workspace. Context denotes placement only
and is not evidence of residence, programme eligibility or a particular property.

## KW-2004 and KW-2005 · Placement and disclosures

NEXT_PUBLIC_PARTNERS_ENABLED=true enables the two placements on the next build.
The default is off. The advertising block follows the organic feed or moving tools.
The feed receives no partner data. Partner ordering uses category, name and offer UUID.
No ranking, search, property comparison, decision engine or assistant code receives a
commission amount. Each card labels the ad and partner, explains the commercial
relationship and identifies the destination. Recheck these placements when changing
housing workflows. Direct visits and attributed visits have equally prominent controls.

## KW-2006 · Attribution

The server rechecks the offer at click time. A direct visit sends no referral identifier
and creates no referral row. An explicit affirmative click creates a random 32-byte code.
Only its digest and temporary account mapping are retained for matching. The outbound
HTTPS URL carries kw_ref as its only query parameter. The browser suppresses referrer
information. The partner must remove the parameter before further navigation, redact it
from logs and never repurpose it. No email, listing, profile, employer or budget is sent.
The partner receives normal web connection information.

## KW-2007 · Verified callbacks

Configure KRIBWISE_PARTNER_KEYS as a server-only JSON object mapping each lowercase
partner UUID to a distinct random 32-byte key encoded as 64 lowercase hex characters.
Exchange keys out of band. Enable KRIBWISE_PARTNER_EVENTS_ENABLED=true only after
callback verification. The endpoint is POST /api/partners/events.

Send X-KW-Partner, X-KW-Timestamp (Unix seconds) and X-KW-Signature. The signature is
lowercase hex HMAC-SHA256 over the exact bytes of timestamp, a period, partner UUID,
another period and the raw UTF-8 JSON body. Decode the hex secret to bytes first.
The five-minute freshness window applies to delivery. Refresh the signature when
retrying. Keep eventId and orderId stable and opaque. Use distinct UUIDs for the
conversion event and the reversal event. Example payload shapes follow.

```json
{"kind":"conversion","eventId":"<uuid>","orderId":"<uuid>","referral":"<64 hex characters>"}
```

```json
{"kind":"reversal","eventId":"<new uuid>","orderId":"<same order uuid>"}
```

Maximum body size is 2048 bytes. Extra fields are rejected. Configure ingress limits
and disable body and signature logging. HTTP 200 acknowledges recorded or duplicate
events. Resolve 409 conflicts against the statement, including reversals arriving before
the sale. Retry transient 503 responses with the same event ID. Signatures establish
the sender. Partner statements supply independent reconciliation evidence.

## KW-2008 · Commission and reconciliation

One conversion consumes the referral's commission opportunity. The original version
fixes the amount. An expired offer may still honour a prior referral within 30 days.
Suspension, expired partner approval, withdrawn offers and withdrawn permission prevent
new matches. Reversals remain available independently of those conditions and use the
original ledger amount. This pilot supports full reversals only. No payouts are issued.
Use import_commission for each partner's latest cumulative net order amount and statement
time. The [operator report](../../infra/review/partner-pilot.sql) identifies missing,
unexpected and mismatched orders. Resolve disputes before settling revenue.

## KW-2009 and KW-2010 · Performance and quality

Review the report per service version. Conversion rate is gross conversions divided by
issued opt-in codes. A code does not prove arrival or represent a unique person.
Direct visits have no tracking. Net commission subtracts reversals. Feedback is voluntary.
A review flag indicates satisfaction below 3/5, perceived conflicts at or above 20%, or
reversals at or above 20% after at least ten conversions. These are pilot assumptions.
Investigate complaints even below reporting thresholds. Use withdraw_service for one
version or suspend_partner for a provider. Re-test the destination before reapproval.

## KW-2011 · Privacy and launch controls

The profile retains withdrawal and feedback deletion controls when placements are off.
Withdrawal removes the matching record. It cannot unsend an earlier code or undo
completed accounting. No partner cookies, advertising pixels, messages or marketing
subscriptions are introduced. Review UK [ASA affiliate guidance](https://www.asa.org.uk/advice-online/affiliate-marketing.html)
and [ICO consent guidance](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/consent/what-is-valid-consent/)
alongside the partner's actual implementation before launch. The pilot does not establish
legal compliance for third-party sites.

Install [hourly cleanup](../../infra/workers/schedule-partner-retention.sql) with pg_cron
or run the equivalent service-role job. Matching expires after 30 days. Feedback drops
out of reports after 90 days. Cleanup physically removes expired mappings and feedback.
Account deletion cascades to both. Agree accounting retention and deletion arrangements
before onboarding partners. For rollback, suspend partners and disable placements.
Keep cleanup, user controls and authenticated reversal processing available.

## KW-2012 · Evaluation

The restricted report covers relevance, conversion, net commission, satisfaction and
perceived conflicts. At least ten responses are required for feedback indicators and ten
ratings for mean satisfaction. Keep results internal. Review independent ranking changes
separately from perceived conflicts. No customer pilot has been run.

The disposable fixture verifies that a £12.50 conversion delivered twice earns £12.50
once, a full reversal reduces the balance to zero, and an older statement cannot replace
the current settlement. Synthetic poor satisfaction and conflict responses trigger review.
Use npm run test:db, npm run test:migrations, npm test, npm run typecheck and npm run build
for regression checks. Live partner callbacks and the production schedule require separate
deployment checks.
