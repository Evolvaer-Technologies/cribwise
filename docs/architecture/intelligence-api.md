# Kribwise Intelligence API v1

## KW-1901 · Contracts

The public schemas live in packages/contracts/external-v1.ts. They are independent of the
generated database types. Both GET operations require a bearer credential and a UUID in
the Idempotency-Key header. Use a distinct UUID for each logical request, including
each subsequent page. Keep credentials out of URLs, client bundles and logs.

| Operation | Scope | Query | Result |
| --- | --- | --- | --- |
| GET /api/v1/rents | rents:list | Optional limit from 1 to 20, default 10, and optional after UUID | data array and next UUID or null |
| GET /api/v1/rents/{reference} | rents:read | None | One data object |

Use next as after for the following page. Pages are ordered by public observation reference.
Each request checks the current catalogue, so rights changes may affect subsequent pages.
Responses include version, requestId and units. Rent amounts are integer GBP pence for the
stated person, room or property basis. Monthly and annual values use the existing 52-week
normalisation. These figures exclude bills, deposits and commute expenses.

Errors carry version and error. Invalid input returns 400, invalid credentials 401, missing
scope 403, unavailable observations or disabled routes 404, duplicate IDs 409, throttling
or exhausted allowances 429 and a failed dependency or delivery check 503.

## KW-1902 · Licensing

Only trusted operators can configure cribwise_api.sources and cribwise_api.observations.
The initial installation grants no data rights. Record the reviewed source, review and
expiry dates, attribution text, retention seconds, display, commercial processing and
redistribution permissions. All three rights must be approved for this API.
Only approve observations whose source licence permits these derived rent calculations.
Bind each approval to a published listing, its exact source, area, weekly rent in pence,
price basis, observed time and expiry. Do not approve synthetic catalogue fixtures.

All customers enabled under v1 share the same approved commercial catalogue. Use only
sources licensed to the entire enabled client group. Both raw and calculated rent carry
the same evidence. Clients must display the attribution, respect the specified rights
and delete cached data at the earlier of validUntil and receipt plus retentionSeconds.
Zero means no storage. Retention outside Kribwise requires contractual enforcement.
Private account records, community content, listing URLs and internal IDs are excluded.

## KW-1903 · Gateway

Apply migrations 060–063 in order after 059. The gateway uses the existing server-only
Supabase service client. Set KRIBWISE_EXTERNAL_API_ENABLED=true only after rights,
commercial terms and deployment controls have been reviewed. Test with isolated data first.
No customer secrets or provider credentials are required to run the automated tests.
Disable the flag to stop public traffic. Disable a client or revoke its credentials to
stop its access independently. Preserve metering records for reconciliation.

## KW-1904 · Credentials

A trusted operator links an existing commerce organisation to cribwise_api.clients.
Set expiry, contract scopes, request ceilings, weights, allowance and overage terms
before enabling it. No user role has direct access to these tables.

Owners use authenticated Supabase RPCs. These are management operations, separate from
the external bearer routes.

- issue_cribwise_api_key(p_org, p_scopes, p_expiry) returns id and secret once. Capture
  the secret directly into a secret manager. Do not log the response.
- list_cribwise_api_keys(p_org) returns metadata only.
- revoke_cribwise_api_key(p_org, p_key) disables a key. Rotate by issuing a replacement
  and revoking the previous key. Ten unexpired, unrevoked keys are allowed per client.

Only SHA-256 digests of randomly generated 32-byte secrets are persisted. Creation and
revocation are audited. API keys belong to the organisation and survive owner changes.

## KW-1905 · Limits

PostgreSQL serialises admission per organisation across processes and keys. Fixed-minute
and UTC monthly attempt counters include scoped denials, retries and duplicates after
credential validation. Capacity reservations expire after 30 seconds. The gateway also
limits URL length, query shape, execution time and simultaneous work per worker.
Configure ingress request, header and per-origin limits before public exposure. Requests
with unknown credentials have no organisation to charge and only hit the worker limits.

## KW-1906 · Settlement

List and detail request weights default to two units and one unit respectively.
The allowance defaults to zero and is fixed for a UTC month when its balance is created.
Overages default off. A positive overage_limit requires a positive overage_pence rate.
Rates and weights are captured at reservation. An empty successful list costs its configured
weight. A missing detail, denied request, abandoned lease or failed calculation costs zero.
Pending units count towards the ceiling. Only successful finalisation consumes units.

Retries of failed or expired attempts may reuse the request ID. In-flight or completed
IDs return 409 across all keys for that organisation. The API does not cache or replay
licensed content. Settlement occurs before transmission. A lost response after commit
can therefore still be billed once. Retry with the original ID to prevent double billing.

Owners and billing administrators use cribwise_api_usage(p_org, p_month) with the first
date of a UTC month for settled quantities and overage totals in GBP pence. No balance
returns null. The ledger records charges for reconciliation and does not collect payment.

## Verification

Run npm run test:db, npm run test:migrations, npm test, npm run typecheck and npm run build.
The database suite uses separate service-role connections for concurrency. Route tests
mock the service boundary. A live Supabase gateway and customer billing rollout remain
separate deployment checks.

## Product expansion · v1.1

Apply 064, 065 and 066 in numeric order after 063. The new RPC checks the operation
against both the client agreement and issued key. Existing live keys gain no scopes.
Every detail product uses the contracted read weight. Only the approved rent page uses
the list weight. Credentials, quota reservations and delivery checks continue to use
the same commercial boundary. New live and sandbox routes are independently disabled
unless their respective server flags are true.

| Task | Method and path under /api/v1 | Scope | Product boundary |
| --- | --- | --- | --- |
| KW-1907 | GET /properties/{reference} | properties:read | Public observation reference, area, bedroom count and garden |
| KW-1908 | POST /true-cost/{reference} | true-cost:read | Monthly low, central and high costs in GBP pence |
| KW-1909 | GET /locations/{reference} | locations:read | Step-free access, station walking minutes and local amenities walking minutes |
| KW-1910 | POST /decisions/{reference} | decisions:read | Hard constraints, unmet criteria and optional garden preference |
| KW-1911 | GET /community/{reference} | community:read | Rounded quiet-surroundings share only |

References identify approved observations, not permanent building IDs. Clients can
obtain references using rents:list. A missing or withheld projection returns 404.
The server does not retain customer preferences or cost inputs in API metering.

**Property and location review.** A trusted operator adds a cribwise_api.publications
row per product with observation time, expiry, reviewed source and approval time.
Property attributes must still match the published listing and source. Location
fields must come from a separately approved location observation. Nulls are unknown.
No journey planning or transport guarantees are implied. All additional evidence
requires the same commercial processing, display and redistribution permissions as
the base observation. Preserve both attributions and apply the earliest expiry and
shortest retention to derived output. A changed projection blocks settlement.

**Cost and decision assumptions.** Submit net monthly extras in monthlyExtrasMinor,
bracketed by lowMinor and highMinor. Use equal values for a point estimate. The engine
prices one advertised unit using the 52-week comparison year. The result omits
unprovided costs. The bounds are input scenarios. For decisions supply the maximum
monthly rent for the advertised basis, minimum bedrooms and required, preferred or
irrelevant garden preference. Only required criteria affect eligibility. Do not infer
tenant suitability, affordability beyond rent, or availability.

**Community eligibility.** The only input is an operator-certified aggregate.
The API has no post, profile or contributor retrieval path. Before setting
public_consent_verified, verify public redistribution consent, one response per
contributor, disjoint response groups, no overlapping releases that enable differencing,
and source withdrawal procedures. Keep individual evidence outside the API schema.
Use approved source-level attribution without names of individual contributors.
Require ten distinct people in each response group and round to ten percentage points.
No subgroup filters or raw counts are exposed. Withdraw by setting
public_consent_verified to false. Approved cohort sizes are frozen for that reference.

### KW-1912 to KW-1914 · Integration

The developer portal at /developers provides owner key management, scopes, expiry,
monthly usage, GBP overage totals and optional pilot feedback. Billing administrators
can read billing and submit feedback. Secrets disappear from the creation view after
60 seconds or another action. The portal displays settled ledger totals. Payment
collection remains separate.

Run npm run generate:openapi after wire changes and npm run check:openapi before
release. The generated OpenAPI 3.1 file is served at /openapi-v1.json. The downloadable
Node example at /kribwise-example.mjs accepts KW_ORIGIN and KW_SANDBOX_KEY.
Enable KRIBWISE_API_SANDBOX_ENABLED=true for /api/sandbox/v1. A single seven-day
sandbox credential per organisation gives access to all synthetic products only.
Rotation invalidates the previous credential. Sandbox limits are 30 attempts per
minute per organisation and a one-hour request ID window. No live metering or
catalogue RPC runs for a sandbox request. A successful sandbox response has zero
units and X-Kribwise-Sandbox set to true.

### KW-1915 · Monitoring

Read infra/review/api-pilot.sql as a trusted operator. Hourly health buckets separate
sandbox and live operations and contain HTTP status, volume, total latency and worst
latency. The success rate excludes 4xx responses and is null without eligible traffic.
Metrics are best effort after delivery with bounded writes. They cannot measure a
total outage with no traffic. Use independent uptime probes in deployment.
The settlement ledger is authoritative for usage and overages.

### KW-1916 · Compatibility and retirement

v1.1 is additive. Consumers should ignore new response fields, handle unknown errors
conservatively and avoid assuming a particular order of evidence. Keep existing request
fields, response meanings, units, scope semantics and pagination compatible within v1.
Publish breaking changes under a new major path and distinct specification. Provide
a migration guide, sandbox comparison examples and at least 90 days of parallel service
for planned retirements. Announce dates in the portal, mark affected OpenAPI operations
deprecated, and provide Deprecation, Sunset and migration Link headers during that
period. Track old-version usage before removal. No v1 retirement is scheduled.
Urgent security and source rights restrictions take effect immediately.

### KW-1917 · Validation and rollback

Run npm test, npm run typecheck, npm run test:db, npm run test:migrations,
npm run check:openapi and npm run test:api-smoke. The smoke test builds an isolated
copy, runs the example with a loopback Supabase stub and checks the mobile portal in
Chromium. PostgreSQL tests exercise the actual RPCs separately. No real credentials
are needed. To roll back, disable both API flags, revoke affected keys or remove
product scopes, and retain the ledger. Do not restore a previous version that could
bypass newly withdrawn rights.

### KW-1918 · Pilot evaluation

Record one voluntary integration outcome, elapsed effort and non-binding monthly GBP
offer per organisation. Use the trusted review query after the cohort closes. Survey
statistics are withheld until ten organisations respond. Record reconciled monthly
base revenue excluding overage, provider costs, infrastructure and support in
cribwise_api.pilot_costs, all in pence. Review cost per completed request, contribution
and margin alongside observed errors, latency, completion and willingness to pay.
Do not treat stated offers as revenue or extrapolate from missing cost records.

Local verification covered six successful synthetic HTTP requests and a simulated
billing ledger. The fixture deliberately injects an HTTP 503 alongside a 200 to
verify that the report measures 50 percent success. This is a test of the calculation.
External onboarding, customer willingness to pay, real reliability and actual margins
remain unmeasured until a live pilot provides those inputs.
