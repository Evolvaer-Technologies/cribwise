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

