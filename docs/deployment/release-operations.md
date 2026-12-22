# Release operations

## Observability

KW-2411 through KW-2414 use existing server logs. Select raw JSON records with event kw.operation.v1. Group by deployment and service using trusted platform metadata. For a restricted five-minute export run

```sh
node scripts/operation-summary.mjs < operations.ndjson
```

The summary counts 5xx errors, 429 responses and measured durations of at least two seconds. It counts missing AI estimates separately. Divide integer nano-USD totals by one billion. Reservations represent budget held for individual attempts including retries. Estimates depend on returned usage and configured prices. Never add these figures together. Reconcile with provider invoices. The AI ledger remains the budget authority.

- Framework and catalogue events report failures only. Use API and sandbox counts separately. Non-AI events share a process limit of 250 per second. Never infer uptime from silence. Check platform request counters and synthetic probes as independent signals.
- Initial investigation triggers are two failed synthetic checks, five API failures in five minutes, or more than 5% slow responses across at least 100 timed calls. Review AI spend at 80% of the configured daily budget. Treat any suspected cross-tenant disclosure as urgent regardless of volume. Tune against hosted observations.
- Restrict access to operators. Configure seven-day log retention unless a specific incident hold applies. Exclude request bodies, query strings, identifiers, headers, stack traces and provider payloads from drains. Check platform-generated access and error logs independently. Test paging and [incident response](incident-response.md) with a synthetic failure before approving a release.

## Recovery

KW-2415 and KW-2416 use PostgreSQL physical backup and archived WAL in a disposable cluster. Run npm run test:restore with a non-root user and temporary disk space. The test stops the synthetic source for a consistent base copy at migration 097, archives changes through 098, inserts a record, creates a named restore point and deletes the record. It restores to a separate data directory with no TCP listener. It checks the missing write is recovered, the upgraded function definition survives, the old query result contract still works and anonymous access remains denied. It also boots the original backup. The test removes its private temporary directory on exit.

Hosted recovery is a separate approval gate. The following is the proposed configuration for the service owner to verify with the database and storage operators.

| Asset | Requested policy | Evidence required |
| --- | --- | --- |
| Managed database | Encrypted daily backups, seven-day retention, continuous WAL recovery where supported, restricted restore role | Last successful backup, latest restorable UTC time, oldest usable point, restore test ID and measured duration |
| Private object storage | Separate encrypted version or backup policy compatible with deletion obligations | Restore a synthetic file and verify its digest and denied outsider access |
| Credentials and deployment settings | Restricted secret manager with recovery access and rotation | Reissue credentials and rebuild from a reviewed revision without exporting secret values |
| External transactions | Retain provider reconciliation references under existing retention rules | Match duplicate, reversed and pending events before resuming callbacks |

Provisional objectives for a hosted rehearsal are a 15-minute database recovery point and a four-hour service recovery time. With daily backups alone, plan for loss of up to one backup interval plus any delay. If a backup fails the gap can be longer. Record the actual latest restorable timestamp and block release if it exceeds the agreed tolerance. No hosted objective is proven by local timings.

Recover into a restricted, isolated project with external delivery disabled. Reconcile legitimate later writes, revocations, deletions, object versions and provider events. Verify migration checksums, RLS, private documents, worker leases and synthetic sign-in. Obtain independent approval before cutover. Preserve the original target for investigation. Remove temporary copies under the retention policy and record the measured loss window and total elapsed time.

## Staging and rollback

For KW-2421 through KW-2423 use the Staging release dispatch from main. Require a reviewer and a main-only branch restriction on the staging GitHub environment. Protect workflow changes and prevent automatic production promotion in the hosting project. These hosted settings need independent confirmation.

1. Configure KRIBWISE_TARGETS and KW_STAGING_ORIGIN as in the [production runbook](production-infrastructure.md). For optional deployment set distinct KW_STAGING_PROJECT_ID and KW_PRODUCTION_PROJECT_ID variables and store KW_STAGING_HOOK as a staging-only secret. Verify its project and main branch in the hosting console. Leave deployment unchecked for read-only verification.
2. Review the migration diff and apply approved compatible staging migrations separately. The workflow checks successful web, database and dependency push runs for the current main SHA. A requested staging hook is called once. It can follow a moving branch, so freeze changes during the run. The workflow checks the staging-only revision header before and after five anonymous probes. A mismatch blocks acceptance. Access-protected staging must permit the runner to reach these probes.
3. For a new external API rollout set KRIBWISE_API_ROLLOUT_PERCENT to 0 before enabling KRIBWISE_EXTERNAL_API_ENABLED. Promote through 5, 25 and 100 after reviewing each window for at least 15 minutes with representative traffic. Use a new deployment for environment changes. Existing enabled deployments preserve full access when the percentage is unset. Invalid percentages exclude all live keys. Cohorts use a stable hash of the credential and can change on rotation. Sandbox traffic is separate.
4. On regressions return the percentage to zero or disable the master switch. Confirm excluded calls return 404 before billable admission. Restore the prior compatible artifact and repeat smoke checks. Pause workers before incompatible changes. Follow the [database rollback strategy](rollback-strategy.md). A physical rewind can discard valid writes and requires separate approval.
5. Attach the matched SHA, smoke artifact, run IDs, recovery observations, reviewer and decision to the [release report](release-evidence.md). No workflow here promotes production.
