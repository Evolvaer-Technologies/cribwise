# Kribwise administration foundation

## Release boundary

KW-2201–2208 are disabled by default. Apply additive migrations 081 through 085
after 080. They introduce an unexposed schema and six bounded authenticated RPCs.
Keep cribwise_admin, private and cribwise_jobs outside the PostgREST schema list.
No migration creates a staff grant or deployment row. The server-only flag
KRIBWISE_ADMIN_ENABLED must be true for the dynamic /admin page to render.
No navigation link or browser service key is required. Hide the route at the
network boundary as well when testing with staff.

The web flag only controls the route. An operator must separately provision the
singleton cribwise_admin.deployment row using the correct environment, fixture or
live. Never mix fixture and live records in the same installation. Each permission
row needs an account UUID, a capability and a finite expiration timestamp. Use an
independently reviewed change through the database operator role. No in-app grant
editor exists. Keep production disabled pending security sign-off.

## KW-2201 and KW-2202 · Access

The route group uses the shared session, Supabase browser client and design tokens.
Staff must have a verified TOTP factor enrolled in Supabase Auth before opening the
console. The console challenges a verified factor and clears the code. The database
requires trusted gateway JWT claims for an authenticated non-anonymous account,
AAL2 and a TOTP event in the last ten minutes. Verify that the deployed issuer
supplies amr method totp with Unix seconds. An access-token refresh alone cannot
extend that window. The interface locks after nine minutes or on page exit.
Locking the interface does not invalidate an issued access token. Revoke the grant
to stop subsequent RPCs, and end the auth session during incident response.

Every call checks the deployment and a current account capability under shared
locks. Revocation waits for in-flight transactions. No permission comes from
user metadata. Keep direct database logins and the ability to set gateway claims
away from application users. No client has direct table access. Audit rows capture
actor, operation, record references, structured ticket IDs and database operator.
Read queries omit search terms. Evidence bodies, MFA codes and email addresses are
excluded. The append-only trigger blocks ordinary mutations, including truncation.
A database owner remains trusted. Use protected database and gateway logs for
failed requests, because transactional events roll back on failure.

| Capability | Permitted work |
| --- | --- |
| dashboard | Read aggregate operations and queue health |
| support | Inspect, open, escalate and resolve an exact account and ticket pair |
| catalogue | Search public properties, units and offers |
| evidence | Read bounded public-scope provenance and revision history |
| review | View pending matches, flag conflicts or ambiguity and reject matches |
| merge | Accept a pending request by ID |
| reverse | List active aliases and reverse an accepted request |
| correct, expire, dispute | Each grants only its corresponding revision operation |
| reprocess | Enqueue a fixed recalculation for the latest evidence revision |
| audit | Inspect the most recent 100 audit events |

## KW-2203 and KW-2204 · Operations and support

The dashboard labels data from the database deployment row. The database signal
means the sampled query succeeded. Queue totals, expired leases and most recent
successful work are observed signals. They do not prove every provider is healthy.
Support requires an external ticket reference such as OPS-123 and an exact account
UUID. The case response includes only workflow and deletion-request states. A
ticket format check cannot prove that an external ticket exists. Restrict support
grants to trained staff and reconcile events with the support system.

## KW-2205 through KW-2207 · Catalogue and identity

Use literal searches of 2–100 characters, up to 25 rows per page. Narrow broad
queries before offset 10000. Public scope is mandatory, including both sides of a
match and its pinned evidence. Search results omit source URLs, raw claims and
unstructured values. Unit rows use canonical dwelling and room levels.

Flag the duplicate and canonical UUIDs with an evidence ID, revision, ticket and
reason. Inspect the pending request and both property records. Use the queue request
ID for merge or rejection. To undo, use the active merge request ID. The existing
KW-304/006 review engine serializes transitions per scope and checks hierarchy,
identifiers and evidence. It preserves original IDs, writes a decision and alias
event, and invalidates derived intelligence. The companion admin event identifies
the signed-in reviewer. After a timeout inspect current state before resubmitting.

## KW-2208 · Evidence

Corrections accept a bounded JSON scalar and create an unverified revision.
Original provenance and prior revisions stay pinned. Disputes mark the next
revision disputed. Expiry sets a validity end and preserves a dispute. These
operations remove previous passport approvals and invalidate scope summaries.
A separate release review is needed before corrected evidence can be displayed.
Reprocessing enqueues the existing recalculation job with an evidence-specific
key and revision version. Repeated submissions return the same job ID. A job ID
confirms queue admission only. Check worker results separately.

## Validation and rollback

Run npm run generate:db-types after changing functions. Run npm run test:migrations,
npm run test:db, npm run typecheck, npm test and npm run test:bundle. The isolated
suite exercises metadata spoofing, stale MFA, missing capabilities, private-scope
denial, concurrent transitions, reversal, audit integrity, release removal and
idempotent reprocessing. Component tests use mocked Supabase challenges. Validate
real TOTP enrolment, revocation, expired claims, deployment labels, worker execution,
keyboard navigation and audit retention in a restricted staging environment before
release. Test the disabled production build for HTTP 404 at /admin.

For emergency shutdown delete the deployment row in a trusted transaction, revoke
staff grants and disable the server flag. Preserve events and historical revisions.
Reverse incorrect merges with the review workflow before planned shutdown. Inspect
outstanding jobs separately. Avoid dropping the schema or rewriting evidence.


## Operational management · KW-2209–2218

Apply migrations 086–093 after 085. Keep the existing administration deployment
and web controls closed during rollout. Migration 087 moves the original community
read and write implementations into the private admin schema and preserves their
public signatures. The old Reports tab is deliberately denied because it returned
reporter identifiers. Use Operational tools for review.

### KW-2209 and KW-2210 · Reports and appeals

Report a contribution from its Community controls using a category and reason.
The moderation grant opens the queue for published, non-group content. Reviewers
see the text and report reason with identifiers for the case and revision. Exclude
personal information from decision reasons. The only initial decisions are dismissal
and reversible hiding. Hiding records history and cancels pending extraction work.
A contributor sees decisions in Notifications and can appeal once. Keep appeals
staff available before enabling restrictions. A separate appeals grant permits
restoration or upholding the restriction on the exact hidden revision. The original
decider, author and reporter cannot decide the appeal. The ordinary community
moderation path cannot restore a managed hidden revision. These notices cover
decisions made through this queue. No external email delivery is implied.

### KW-2211 · Background work

Use jobs to inspect safe fields for enrichment, notification and extraction jobs.
Filter by failed for dead letters. A separate retry grant resets attempts on a
failed job and preserves its identity. The action requires a ticket. An hour must
pass before a second manual retry of the same job. Recheck the failure cause and
delivery provider before reissuing notifications. The delivery must still be queued.
Extraction requires the current published revision and active intelligence consent.
Worker leases, candidate text and raw errors are excluded.

### KW-2212 and KW-2213 · Telemetry

Use providers for source permissions, transport terms, availability, quota, data
timestamps and recent schema failures. The API licence indicator describes source
permissions only. Individual observations must still pass all API publication and
freshness checks. Missing or stale availability samples are unknown after 15 minutes.
Use ai for seven-day model attempts, token totals, p95 latency, failures, estimated
USD, unpriced attempts and mean normalised evaluation scores per suite.

Connect a trusted log or probe consumer to recordOperationalSample in
infra/workers/operations.mjs. Provision a separate database login with USAGE on
cribwise_admin and EXECUTE only on provider_sample and model_sample. Leave table
access revoked. Pass a stable event UUID in id, observation timestamp in time,
event type in type and the following fields in data.

| Type | Fields |
| --- | --- |
| provider.probe | provider, available, schemaFailed, remaining, quota, dataAt |
| ai.usage | model, outcome, latencyMs, inputTokens, outputTokens, estimatedUsd |
| ai.evaluation | model, suite, score from zero to one |

Route the existing AI service usage logs through the consumer. Supply probe events
and evaluation results from approved monitoring and evaluation jobs. These feeds
require deployment configuration. Use controlled model, suite and provider names.
Do not forward prompts, responses, private URLs or identities. The adapter projects
typed counters and deduplicates deliveries. Configure sample cleanup under the
approved retention policy. Raw log storage has a separate lifecycle.

### KW-2214 · Commercial controls

Use billing to inspect exact purchase and price IDs, including refund and subscription
status. Pause a price to stop new checkout use. Existing purchases are unchanged.
Use entitlements to inspect or revoke a grant, organisations to inspect or disable a
tenant and partners to inspect or suspend an approved partner or withdraw an offer.
These are separate privileges. Reconcile payments through the established provider
workflow. Payment identifiers and webhook bodies stay out of the console.
Recover through reviewed catalogue publication, a replacement grant, controlled
tenant reactivation or renewed partner approval. Preserve previous transactions.

### KW-2215 · Rollout and shutdown

All eleven operational modules start disabled. Grant flags separately to a release
operator. Use Rollout settings to obtain the current revision. Set rollout requires
that revision, a ticket and an integer percentage of eligible staff. The database
uses a deterministic account and feature bucket. Grants and fresh MFA still apply.
Emergency disable supersedes a stale revision and increments the version. Refresh
settings before restoring a previous percentage. The flag controller remains
available for recovery. These flags govern staff operations, independently of
customer-facing product flags and the global console gates.

### KW-2216 · Privacy handling

Signed-in users can submit, inspect and cancel requests from the Privacy page.
Staff see the reference, kind, state and applicable deletion-request status. Ask
the requester to reference the case over the approved support channel. Verify
identity before supplying data. Use one ticket from review through resolution.
The final reason is visible to the requester. Carry out the actual export, correction,
retention decision or deletion through the relevant private service. A case update
alone cannot erase data, cancel a pending deletion or deliver an export. The existing
account deletion confirmation and grace period remain in force. Ensure the privacy
queue is staffed before deploying the customer form.

### KW-2217 and KW-2218 · Audit and verification

The operations gateway checks the capability and rollout before dispatch. Committed
changes append actor, operation, target, ticket and bounded outcome in the same
transaction. Queue reads log the operation, and commercial reads log the target.
Audit access requires audit. Decision text, reporter identities, prompts and case
correspondence stay out of events. Protected gateway logs are needed for denied
requests. Database owners remain trusted. Copy audit events to separately protected
storage if independent administrator oversight is required.

Run npm run test:db and npm run test:migrations with disposable PostgreSQL. Run
npm run typecheck, npm test and npm run test:bundle for the client and contracts.
The tests cover access denial, concurrent retries, independent review, extraction
consent, sent delivery protection, billing redaction, emergency disable, stale
configuration recovery and cancellation. Before production, exercise real staff
MFA and the approved collectors in restricted staging. For rollback disable modules
and the console, stop collection and preserve case histories, audit records and
worker identities. Keep an alternative support route open for appeals and privacy
requests while the console is unavailable.
