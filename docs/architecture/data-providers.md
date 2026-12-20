# External property data providers (KW-501)

The server workspace `@evolvaer/intelligence` exposes contracts, ProviderRegistry, enrich and postgresStore. The testing subpath exports mockEnergy. There is no production registration, scheduler, new route or migration. Follow the [licensing register](provider-licensing-register.md) before adding any real adapter.

## Worker boundary

Use one long-lived registry per worker and a dedicated checked-out PostgreSQL client per job, outside any other transaction. A future [enrichment worker](enrichment-jobs.md) can call

```ts
const receipt = await enrich(request, {
  registry,
  store: postgresStore(client),
  authorize: request => allowedProviderIdsForJob(principal, request),
  signal: jobSignal,
})
```

The caller must implement the policy function. Authenticate the job, verify current access to the scope and target, permission to send its identifiers to each provider and permission to write the requested attribute. Return an empty list on denial. Never pass client-supplied permission lists or expose the privileged store to HTTP callers. Set database statement and lock timeouts within the job lease.

Use one stable UUID eventId per logical observation, distinct for each refresh. Provide scopeId, target (id and level), registryId and addressId of existing rows and a Passport attribute. The worker checks authorisation before lookup and again before writing. The store resolves the active property, registry reference and address together. Missing identity, unknown precision or a dwelling or room without unit precision and a label stops retrieval. Matching is exact within a configured namespace and country. Providers receive only reference, namespace, country, unit, level and attribute. Even these identifiers can be sensitive. Do not log requests or provider bodies.

## Registration and retrieval

Implement Provider.fetch, validate and normalise. Declare a versioned definition with source type and origin, country codes, namespace, attributes, minimum precision, authentication, limits, licence, refresh seconds, estimated per-attempt Money cost, validation and normalisation descriptions. Inject credentials in the server adapter. Use fixed approved destinations, prohibit arbitrary redirects, propagate cancellation and validate the provider's identity fields independently of the query. The mock echoes fixture identifiers solely for testing.

Register with configured, available and priority settings. Higher priority wins, then provider ID. The production registry accepts only approved, commercially usable, storable, redistributable and derivable data without retention deadlines or mandatory display credit. These conservative gates reflect current Passport capabilities. The synthetic registry accepts only test definitions. Synthetic PostgreSQL writes additionally require the disposable test session marker.

A fresh scoped claim from any eligible cache-enabled adapter avoids retrieval. Its source reference binds provider version, refresh interval, attribution, review mode and a digest of the identity inputs. Revisions, corrections, supersession, withdrawal, dispute and expiry constrain reuse. Bump the version on mapping or terms changes. Disabling cache still allows replay detection.

Retrieval has an eight-second overall signal, individual deadlines, at most three attempts per provider and a streamed JSON limit of 256 KiB or less. Network errors, timeouts, 408 and 5xx can retry after 50 and 100 ms. Other failures including 429 fall through to alternatives. Every attempt reserves quota and concurrency until settled. Three consecutive failures open a 30-second circuit. Limits are per registry and fixed minute window. Coordinate quotas across replicas and honour provider-specific cooldowns before scaling. Cost is metadata only. The signal cannot interrupt synchronous validation or database work.

## Evidence and Passport

Only a known value matching reference, level, unit and attribute with valid observation and expiry times proceeds. Freshness ends at the earlier of provider expiry and retrieval plus refresh interval. Observation time remains independent. In a transaction the store locks the scope, rechecks identity and event uniqueness, then appends source, evidence and observation. Differing active normalised JSON values for the same scoped target and attribute produce conflict links and a disputed incoming record. Otherwise verification starts unverified. Preserve original claim values without retaining entire responses. Adapters must align units and periods before comparison.

The transaction invalidates target insights and dependent insights in scope. The [Passport](property-passport-api.md) reads the committed observations on its next authorised query. Public approval remains separate. No evidence is automatically published. Concurrent jobs can incur duplicate retrieval charges but the same event cannot append twice.

Receipts give an evidence ID and stored, cached or replayed status. Denied, unresolved and ineligible require permission, identity or configuration review. Unavailable means no usable response. Apply bounded job retries for transient failures. Invalid requests, aborts, event collisions and database failures can throw. Sanitise errors at the worker boundary.

## Verification

Run `npm run test:integration` for synthetic adapter tests and `npm run test:db` for isolated PostgreSQL ingestion and Passport checks. No external lookup or key is needed. These tests do not establish real provider coverage, contractual rights or distributed throughput.
