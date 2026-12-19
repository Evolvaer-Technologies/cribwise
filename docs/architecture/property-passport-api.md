# KW-310 · Digital Property Passport API

## Deployment boundary

Apply 007_property_passport.sql after 006 through the normal reviewed migration process. PostgreSQL 15 or later is required for the nullable anonymous quota key. Migration 007 leaves the existing canonical_properties flag unchanged. Keep it disabled until release approval. No backfill, public release or correction processing runs automatically. Expose only the normal public RPC schema to PostgREST. Keep private and cribwise_passport outside exposed schemas.

The Next.js server uses NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. It never needs a service-role key. Pass an optional Supabase access token in the Authorization Bearer header. No cookie or URL identity fallback is supported. Supabase verifies the token and supplies auth.uid() in the RPC transaction. A failed authenticated request never retries anonymously.

## Read contract

GET /api/properties/{propertyId} accepts one UUID and optional section, offset and limit parameters. For example, GET /api/properties/00000000-0000-4000-8000-000000000010?section=history&limit=10. The example ID is synthetic.

| section | Result |
| --- | --- |
| passport (default) | Identity, latest eligible observations by topic, up to five recent observation references, offers, supported insights and missing categories |
| overview | Canonical record level, physical type, occupancy and resolved ID |
| identity | Requested identity and canonicalId after active KW-307 alias resolution. No raw address or registry identifier is returned. |
| history | Historical observations including replaced values marked superseded and expired values marked stale |
| evidence | Current supporting claims, including those without an observation, identified by evidence ID and revision |
| offers | Visible offers in stable ID order with money in minor units, period, basis, bills and source |
| insights | Eligible summaries with generation time, confidence, derivation version and pinned supporting evidence |

History, evidence, offers and insights use limit 1–50 (default 20) and offset 0–10000. Use nextOffset until null. The full passport starts at zero. If moreOffers or moreInsights is true, continue with the respective section at offset equal to the initial limit. Results may change between requests if evidence changes. Use smaller windows for frequently changing data.

All reads return the shared PropertyPassportSchema envelope. Only the requested section is populated alongside identity. History pages carry full observations in facts. The history array in the aggregate is a compact chronological index. The identity.id remains the requested ID. A caller wishing to view canonical evidence must request canonicalId separately under current authorisation. Resolving an alias never moves historical records or runs fuzzy matching against other users' data.

### Interpretation

- Identity and offer values carry conservative verification, confidence and freshness metadata. A confirmed expense source alone does not establish independent verification. An empty result for an authorised section is valid.
- Each fact has an attribute, status, normalised value, source type, evidence ID and revision, verification, observation and retrieval timestamps, validity bounds, freshness, confidence and confidence dimension. Null confidence means unknown. Extraction confidence does not verify a claim. Values use a bounded scalar, KW-302 money or a KW-303 measurement. Unknown, unavailable and not applicable retain distinct status codes.
- The aggregate prefers non-expired evidence, then the latest observation time with retrieval fallback. Community observations have a dedicated topic. Inspect history and evidence for alternatives. Disputed facts remain labelled and cannot support a derived insight. An unexpired validity interval means current under the supplied dates. No expiry gives unknown freshness. An expired fact can appear as a stale fallback.
- missing describes absent categories in the aggregate page. A stale or disputed reported value still counts as present. Never convert absent values to zero, treat asking rents as achieved rents or interpret an unavailable listing as a tenancy.
- Only explicitly supported attribute keys enter the projection. Use the KW-308 category names, bedrooms, bathrooms, floor_area, identity, physical_type, occupancy or community. An unrecognised or malformed detail is omitted. Invalid identity or malformed RPC envelopes fail closed.

## Corrections

POST /api/properties/{propertyId}/corrections requires a bearer token and application/json. No query parameters are accepted. The body is read with a 4096-byte streaming cap. Supply exactly one supported attribute and a trimmed, non-empty note of at most 1000 characters.

```json
{"attribute":"epc","note":"Please review the rating against the updated certificate."}
```

HTTP 202 returns a submissionId and pending status. The private queue stores the submitting account, property ID, field, note and timestamp. Treat notes as untrusted private text. Never publish them or apply changes automatically. A reviewer must independently assess the report and follow the revision and invalidation workflow. Account or property deletion cascades to pending submissions. Neither a reviewer UI nor an automated correction worker is included. Each successful submission creates a separate request.

| HTTP status | Meaning |
| --- | --- |
| 200 / 202 | Read succeeded / correction queued |
| 400 / 413 | Invalid ID, parameters or JSON / body too large |
| 401 | Missing required credentials or invalid token |
| 404 | Absent, retired, disabled or inaccessible property |
| 429 | Shared quota exhausted. Retry-After is 60 seconds. |
| 503 | Missing configuration, timeout or unavailable service |

## Disclosure controls

The public function runs with invoker permissions. Existing property and offer RLS still enforce scope, feature availability, listing publication and offer expiry. The migration adds read access to source and valid_until for RLS-visible offers only. A separate security-definer helper uses an empty search path and independently checks the feature gate, retirement, owner and current membership. Restricted processing scopes have no read path. The helper validates bounds even when called directly. The three new private tables have RLS and no client grants.

Public scope alone does not approve evidence. An administrator must review the exact normalised value and insert its evidence_id and revision into private.cribwise_passport_releases. Review new revisions independently. For public insights approve the insight_id separately and every supporting revision. Treat approved revisions and summaries as immutable. Revoke approval before replacing content. Only approve content suitable for unrestricted disclosure. Free-text summaries still require human privacy review. Raw source references, originals, notes, owner IDs, precise addresses and nested metadata are excluded.

Withdrawal hides all revisions of the affected evidence ID. Replaced revisions cannot back a current insight. Invalidated, disputed, expired, unavailable or cross-property support suppresses the whole insight. Insights with over 50 dependencies are omitted instead of returning incomplete provenance. Existing KW-307 merges invalidate derived intelligence in the affected scope.

## Operations and verification

One bounded RPC serves each request with a six-second server deadline. History, offer and current insight indexes support retrieval. No shared application cache is used. Responses set private, no-store and vary by Authorization. PostgreSQL counters apply fixed minute windows to accessible requests across instances. Anonymous reads share 300 requests per minute. Each signed-in account has 60 reads and five corrections per minute. The shared anonymous bucket can become a contention point under sustained load. Monitor usage and add edge protection before high-volume rollout. The helper writes counters, so use a writable database connection.

Run npm run typecheck, npm run test:unit, npm run test:integration, npm run test:migrations, npm run test:db, npm run build and npm run test:e2e. HTTP tests mock Supabase. Disposable PostgreSQL tests cover feature gates, releases, membership changes, correction access, alias reversal, withdrawal, insight invalidation and actual response contract parsing. Live PostgREST configuration and production load are outside these tests.
