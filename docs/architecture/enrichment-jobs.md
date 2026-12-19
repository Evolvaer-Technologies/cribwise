# KW-311 · Background property enrichment

## Status

Migration 008 adds a private PostgreSQL queue after 007. The Node worker in `infra/workers/enrichment.mjs` accepts an injected pg Pool and a registry of trusted handlers. Only disposable database tests register synthetic handlers. There is no production producer, handler, HTTP endpoint, cron registration, provider call or deployment in this change. The canonical property feature flag is unchanged. The queue is separate from that flag and requires explicit database grants.

## Enqueue and dispatch

Use `enqueue(db, job)` on a trusted server after authorising the target and processing purpose. An optional caller-owned transaction can commit the source change and enqueue together. Retry an uncertain commit with the same key. The function returns the durable job UUID.

| Input | Contract |
| --- | --- |
| type | resolve_property_identity, refresh_official_records, refresh_location, process_community_observation, recalculate_derived_intelligence or invalidate_insights |
| scopeId, propertyId | Exact KW-304 scope and building, dwelling or room UUIDs. A composite foreign key prevents cross-scope targets. |
| observationId | Required only for process_community_observation. Must belong to this exact property and scope. |
| version | 1–64 letters, digits, dots, underscores or hyphens. Use a reviewed processing version. |
| key | Stable opaque UUID per logical event. Uniqueness includes scope, type and version. Reuse against a different target fails. |
| priority, schedule | 0–100, higher first, default 50. Supply a finite timestamp with timezone or omit for immediate eligibility. |
| maxAttempts, backoffSeconds | 1–8 attempts including the initial claim, default 4. Initial delay 1–300 seconds, default 10. |

Repeated enqueue retains the original settings, schedule and outcome, including terminal results. No query text, URLs, personal notes, credentials or arbitrary job payloads are accepted. A job references records rather than copying them. Removing a referenced property, scope or observation cascades to its jobs.

Invoke `await runBatch(pool, handlers, { concurrency: 2, timeoutMs: 10000 })` once per authorised scheduling tick. Handler keys are supported job types. An empty registry returns immediately. Supply only implementations that understand the queued processing versions. Check the version before acting. No job-specific logic ships in the worker.

## Reliability contract

- Use READ COMMITTED and autocommit for worker queries. Never keep the claim transaction open during handler work. A short transaction-scoped advisory lock serialises admission. SKIP LOCKED skips busy rows, and each claim reserves up to four available slots across the database. A lower per-invocation cap limits fan-out locally.
- Selection orders by priority, schedule and job ID. Only due rows for registered types are eligible. Each claim increments attempts, issues a fresh random lease token and grants 30 seconds. Clock comparisons for scheduling and settlement use PostgreSQL time.
- The handler receives a frozen descriptor with jobId, type, scopeId, propertyId, observationId, key, version and attempt, plus an AbortSignal. Check current authorisation, target status, consent, retention and evidence revisions immediately before performing effects. The queue does not authorise access to the source data.
- Assume at-least-once delivery. Persist the job ID or scoped event key under a unique constraint in the same transaction as an effect. For external systems use their idempotency mechanism. A crash after the effect but before acknowledgement can replay the job. The lease token only protects settlement. An in-memory set is suitable solely for the synthetic test.
- Fulfilment means success. Throw PermanentFailure for a terminal condition. Other exceptions become transient. Timeouts abort the signal. The execution budget includes claim latency and is limited to 20 seconds. Cancellation is cooperative. Handlers must pass the signal to I/O and stop on abort. Isolate CPU-bound or non-cooperative work in a separately supervised process. Four leases bound admitted work, not effects from a stalled worker after lease expiry.
- A claim recovers expired running rows first. Recovery is demand-driven. Without a subsequent tick, expired jobs remain recorded as running. Retry delay in seconds is min(3600, backoffSeconds × 2^(attempts − 1)). A final failed attempt or permanent error ends in failed. Only timeout, transient, permanent and lease_expired are persisted. No exception text or stack is stored.
- Worker database round trips have three-second caller deadlines. Configure short pool checkout, statement and lock timeouts too. A client deadline cannot cancel an already committed operation. A claim error leaves any committed lease recoverable. Settlement returns succeeded, retry, failed or lost. An unconfirmed result means the acknowledgement could not be verified. Inspect durable state before intervening. Never mark a stale token successful.

## Access and scheduling

Keep cribwise_jobs outside PostgREST exposed schemas. RLS is enabled with no table policies for callers. Routine execution and schema access are revoked from PUBLIC, anon, authenticated and service_role. Only the database owner is provisioned initially. The routines use fixed empty search paths and definer privileges. Worker credentials grant queue-wide capabilities across scopes. Keep them in an isolated server environment with no browser or preview access.

For a future authorised deployment, provision separate restricted producer and worker logins. Grant USAGE on schema cribwise_jobs to each. Grant EXECUTE on cribwise_jobs.enqueue only to the producer and on cribwise_jobs.claim and cribwise_jobs.settle only to the worker. No direct table grants are needed. Use TLS, isolated environment credentials and a dedicated pool with bounded connections. The repository currently installs pg as a development dependency. Include pg as a runtime dependency in the future worker deployment.

The preferred initial deployment is an authorised Node 22 scheduled process outside the web request lifecycle. Start with one invocation per minute, await one batch and close the pool. Allow at least 30 seconds for startup, work and settlement. Monitor queue age and tune cadence against capacity and cost. The polling interval can extend observed retry delays. Use one scheduler per environment.

- [Supabase Cron](https://supabase.com/docs/guides/cron) can schedule SQL or an authenticated HTTP trigger. SQL enqueue is possible. Do not claim a job inside a cron transaction and then expect a Node handler to run automatically. Use an authorised worker to claim and acknowledge it.
- [Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs) is an alternative when the project plan and function duration permit the cadence and execution budget. A future Node endpoint must reject missing or invalid CRON_SECRET bearer credentials, await the bounded batch before responding and allow shutdown time. Never rely on continued execution after the request returns. Do not expose job data or raw errors in responses.
- For a short-lived serverless worker use the [Supabase transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) and unnamed parameterised queries. Admission uses transaction-scoped locks and requires no session affinity. Verify role access, timeouts and pool limits on a disposable deployment first.

## Operator checks

Run this aggregate check as an authorised database operator. Do not export job IDs, lease tokens or property references to shared dashboards.

```sql
select job_type, status, failure_code, count(*) as jobs,
       min(scheduled_at) filter (where status in ('queued','retry')) as oldest_schedule,
       count(*) filter (where status='running' and lease_until<=now()) as expired
from cribwise_jobs.queue
group by job_type,status,failure_code
order by job_type,status;
```

Alert on persistent expired leases, terminal failures, growing overdue age and repeated unconfirmed outcomes. Pause the scheduler and producers for rollback, drain or allow outstanding leases to expire, and preserve queue history. After fixing a terminal failure, review possible prior effects and use an explicitly approved new processing version or event key for replay. No automatic requeue of failed jobs is provided. Retain completed keys for the required deduplication window. Removing completed rows can allow replay. Define retention before enabling live producers.

## Verification

Run `npm run test:migrations` and `npm run test:db`. The latter includes infra/tests/enrichment-jobs.mjs with disposable fixtures for all six types, isolated role grants, privacy boundaries, concurrent admission, duplicate events, scheduling, retry limits, cancellation, lost acknowledgements, crash recovery and synthetic effect deduplication. Existing account-cleanup tests verify job deletion. These checks do not invoke live services.
