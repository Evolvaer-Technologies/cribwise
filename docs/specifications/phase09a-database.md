# Phase 09A · Database, Identity and Authorization

## Scope

Phase 09A adds additive persistence and authorization foundations. No production migration or deployment was performed.

## Migrations

| Migration | Capability |
|---|---|
| 107_housing_intents.sql | Account-owned housing intentions, versions, idempotency and lifecycle RPCs |
| 108_property_pulse_statuses.sql | Pulse status, media metadata, publisher authority checks, public feed view and expiry |
| 109_property_watches.sql | Durable watch preferences, account isolation and unwatch RPC |
| 110_professional_analytics.sql | Private event receipts and aggregate-only professional analytics with suppression |
| 111_transactional_outbox.sql | Transactional outbox, worker roles, leases, retries and settlement |
| 112_phase09_retention.sql | Retention policies and a retention worker boundary |

## Existing entities reused

- Canonical properties and property scopes from migration 005.
- Rental listings and rental offers.
- Housing profiles from migration 033.
- Existing groups and private member helpers.
- Contributor roles and listing claim authority from migrations 105–106.
- Existing notification subscriptions and worker queue patterns.
- Existing account deletion cascade behavior.

## Authorization

Frontend role checks remain presentation-only. Database RPCs and RLS enforce:

- Intent ownership and group-owner proposal scope.
- Professional role, listing claim, status and authority verification.
- Account-only watch ownership.
- Public status visibility only for active, published, eligible listings.
- Professional analytics visibility only to the aggregate account owner.
- Worker-only outbox and retention operations.

## Rollback

The migrations are forward-additive. Rollback is operationally achieved by preserving 001–106 and reversing 107–112 in descending order only in an isolated environment. Do not drop `kw_backend_worker` or `kw_retention_worker` if active jobs exist. Before reversal:

1. Stop outbox and retention workers.
2. Export all rows in 107–112.
3. Confirm no frontend is calling the new RPCs.
4. Reverse 112, 111, 110, 109, 108, then 107.
5. Re-run 001–106 migration and RLS tests.

## Forward recovery

If a migration fails, roll back the containing transaction and correct only the migration file and test. No partial 107–112 state is expected. Once replay is green, stage first and require a matched database revision/branch gate.

## Account deletion and retention

- Intents, watches and analytics cascade with account deletion.
- Pulse publisher account is set null on account deletion; statuses must be restricted/expired by a worker before public delivery.
- Outbox account references are set null for retention.
- Status media metadata purges only after a status lifecycle expires/withdraws/restricts and retention age passes.
- Storage objects require a separate storage cleanup job.

## Production deployment plan

1. Obtain a disposable Supabase replay with migrations 001–112.
2. Run cross-account and revoked-authority tests.
3. Re-run migration, RLS, recovery and restore suites.
4. Back up and measure staging schema.
5. Apply 107–112 additively to staging.
6. Verify RPC grants and public feed view.
7. Run frontend preview against staging.
8. Obtain explicit deployment approval.
9. Apply migrations to production.
10. Verify read-only public status and private RPC behavior.
11. Revert by forward recovery or stop workers if any acceptance check fails.

## Test evidence

- Migration suite: 10 passed.
- Database RLS suite: 151 passed, 3 skipped.
- Recovery suite: 5 passed.
- Restore suite: 1 passed; 112 migrations recovered to the pre-incident WAL marker.
- Web typecheck: passed.
- No staging or production migrations were applied.
