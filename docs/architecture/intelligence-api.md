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
