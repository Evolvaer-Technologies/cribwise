# Production rollout and recovery

## KW-2401 — Deployment inventory

Vercel builds the Next app from apps/web with the repository lockfile. Supabase supplies auth, PostgreSQL, REST and private storage. PostgreSQL owns durable work. Existing worker runners must poll it. Redis backs shared quotas for enabled integrations. Stripe, partner, transport and AI providers remain optional. No additional broker, cache or deployment pipeline is required.

Review the [environment strategy](environment-strategy.md), Git integration and promotion controls. Web CI checks application code and browser behaviour. Database CI uses disposable databases. Anonymous smoke checks do not establish backend isolation. The protected staging job requires a reviewed main push and KW_LIVE_TESTS_ENABLED. Keep production releases and migrations separate from CI.

## KW-2402 — Environment pins

Set KRIBWISE_ENV explicitly at build and runtime. Next checks configuration during builds and server startup. Type generation can run offline. Use a protected KRIBWISE_TARGETS variable with one JSON object, for example

```json
{
  "production": {"site":"https://app.example.invalid","supabase":"https://prod.example.invalid"},
  "staging": {"site":"https://stage.example.invalid","supabase":"https://test.example.invalid"},
  "development": {"site":"https://dev.example.invalid","supabase":"https://dev-db.example.invalid"}
}
```

- Development defaults to sample data with no backend or a local HTTP Supabase instance. Remote development needs the registry and a dedicated project. Remove unpinned local overrides before starting.
- CI uses loopback fixtures. Preview uses sample data without credentials. Keep private integrations out of both. A dedicated staging project's Vercel production branch can set KRIBWISE_ENV=staging.
- Staging and production need distinct HTTPS origins. Set KRIBWISE_SITE_ORIGIN and NEXT_PUBLIC_SUPABASE_URL to their matching entries and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to the project's publishable key. If configured, COMMERCE_BASE_URL must match the site. Rebuild per environment because browser settings are compiled in.
- Put the registry in the GitHub staging environment variable and provide KW_LIVE_SUPABASE_URL, KW_LIVE_SUPABASE_PUBLISHABLE_KEY and synthetic account settings only to staging steps. The manual staging checker also requires the registry.
- Add KRIBWISE_AI_REDIS_URL and KRIBWISE_IMPORT_REDIS_URL to the corresponding registry entry when used. Set matching URL and token pairs in runtime settings. Hosted imports require shared quotas. Hosted AI with OPENAI_API_KEY requires shared quota settings and KRIBWISE_AI_HASH_KEY.

Pins catch mismatches. Operators must independently verify project ownership, storage, callback allowlists, provider accounts and secret scopes. Never seed lower environments from private production data.

## KW-2403 — Credentials

After migration 098, run infra/review/production-roles.sql once as a role administrator. It fails on existing role names. Inspect conflicting grants before proceeding. Verify effective grants including PUBLIC and inherited access on the deployed database. Keep owner and migration credentials outside web and worker settings.

| Server-only secret | Database role | Purpose |
| --- | --- | --- |
| KRIBWISE_API_RPC_TOKEN | kw_api_rpc | API admission, settlement and health |
| KRIBWISE_PARTNER_RPC_TOKEN | kw_partner_rpc | Verified partner events |
| KRIBWISE_PAYMENT_RPC_TOKEN | kw_payment_rpc | Verified payment events |

Use the project's trusted JWT issuer with the exact role claim and short expiry. Keep signing keys outside the app. Inject distinct tokens through environment-scoped secret storage. Renew and redeploy before expiry, verify each permitted RPC and a denied cross-service call in staging, then retire old credentials. For emergency containment revoke the affected role grant from authenticator and check active sessions. Remove broad service keys from web settings before rollout. Missing credentials leave protected operations unavailable.

Give each worker a separate TLS-verified database login with only its assigned role. Use SET ROLE kw_extraction_worker or kw_enrichment_worker on dedicated connections with finite statement and connection timeouts. The deletion script uses only KRIBWISE_DELETION_DB_URL and sets kw_deletion_worker. Never put worker URLs in Next settings. Rotate one login at a time, drain its pool and revoke the previous login.

Contributor verification document cleanup uses a separate `kw_contributor_cleanup_worker` login and `npm run process:contributor-document-cleanup`. It requires `KRIBWISE_CONTRIBUTOR_CLEANUP_DB_URL`, `KRIBWISE_CONTRIBUTOR_STORAGE_URL`, and `KRIBWISE_CONTRIBUTOR_STORAGE_KEY` only in the worker environment. The Storage credential is privileged; keep it outside Next.js, limit its operational use to this worker, and monitor failed or ambiguous jobs. Do not enable verification uploads until this worker and its retry path have been validated on the production Storage versioning implementation.

## KW-2404 — Threat review

Review the [threat model](../security/production-threat-model.md) before changing external destinations, privilege boundaries or stored data. Keep administration closed pending validation.

## KW-2405 — Dependencies

Run npm ci and npm run scan:dependencies. The read-only workflow checks pushes, pull requests and weekly advisories. High and critical findings fail the check. Investigate lower severity results and registry outages separately. The listing parser now uses parse5 directly. Run extraction regressions on parser upgrades.

## KW-2406 — Request budgets

Listing reads cap rows at 1,000 and responses at 2 MB. Geographic guides use a 1 MB limit. Postcode and Stripe responses cap at 512,000 bytes. Import quota responses cap at 4,096 bytes. Apply deadlines through body consumption. Track timeout, rejection and unavailable rates by service without request bodies. Inspect upstream failures before raising limits.

## KW-2407 — Database evidence

Run npm run measure:queue on disposable PostgreSQL. Before 098, with 50,000 synthetic rows and 100 due, five measured warm runs after warmup gave median due selection of 0.021 ms with 10 blocks and expired lease selection of 0.004 ms with 3 blocks. The existing extraction_job_due index was sufficient. These candidate scans exclude the complete claim transaction, eligibility joins and network time. Compare plans, buffers, queue age and contention at representative load before introducing indexes or caches.

## KW-2408 — Durable processing

Apply numbered migrations in order through 098. Pause extraction polling and drain active leases first. Run community batches on the existing worker schedule at READ COMMITTED. Commit claims before provider calls. Four global slots, 30-second leases and token checks prevent concurrent settlement by stale workers. Use the stable jobId as the provider idempotency key. Delivery is at least once. Handlers must honour abort signals because a timeout cannot undo remote work.

## KW-2409 — Failed integrations

The next poll recovers expired claims. Transient failures back off exponentially up to 300 seconds. Permanent or exhausted jobs enter failed status for restricted review. Monitor oldest due work, expired leases and failures by code. Pause polling during persistent provider outages. Investigate by job ID, verify consent, revision and prior external effects, then use an authorised retry or new revision. Never reset attempts in a loop. A client timeout leaves commit status uncertain. Let leases recover before retrying.

## KW-2410 — Validation and rollback

Run npm run test:infrastructure, npm run test:migrations, npm run test:db, npm run test:recovery, npm run typecheck, npm test, npm run test:e2e, npm run test:bundle, npm run test:api-smoke and npm run test:living-smoke. Confirm isolated targets, provider sandbox callbacks, feature-off paths and recovery on staging before promotion.

On failure stop new claims and disable affected features. Preserve job history and audit records. Restore a compatible app build with matching environment pins. Keep integrations disabled if an older build expects broad credentials. Prefer a reviewed forward migration for queue fixes. Rehearse database restoration separately before release. Resume workers gradually and monitor rejected settlements and dead letters.
