# Application rollback and database recovery

## Prepare compatible releases

1. Record the currently serving Vercel deployment and commit, configuration scope, applied migration ledger and SQL checksums. Compare the live schema, policies and function grants with the expected baseline. Resolve drift before proceeding.
2. Use a new ordered migration for each change. Expand first with nullable fields, compatible defaults, new tables with access policies or parallel functions. Keep the old read and write paths usable. Review locks, statement timeouts, grants, ownership, RLS and cascade implications.
3. Exercise `npm run test:migrations` and `npm run test:db`. The migration suite bootstraps an empty application schema and upgrades populated 001 and 003 databases through the remaining SQL. It compares existing table contents, owner visibility policy and trigger grants. Fixture data includes an owner, membership, invite, comparison and, from 003, catalogue and personal library. Extend the fixtures for later deployed baselines. Test new columns and intentional transformations with explicit preservation assertions.
4. Rehearse both application versions on the upgraded staging schema. Make backfills resumable, bounded and independently observable. Validate counts and access before switching reads. Defer removal of old structures until the rollback window ends and older clients are retired. Destructive changes require separate review and approval.
5. Agree a recovery time and acceptable data-loss window with the owner. Verify backup availability, timestamps, retention, encryption access and point-in-time recovery entitlement. Rehearse restoration in an isolated restricted recovery environment. Keep production data out of ordinary staging and CI.

## Application incident

1. Stop rollout, further migrations and automation that could redeploy the faulty revision. Record incident time in UTC, affected routes and release identifiers. For exposure or corruption, restrict affected access and writes first. Preserve redacted evidence.
2. Check whether the previous deployment remains safe against the **current** schema, authentication settings and credential versions. If compatible, use the approved [Vercel rollback procedure](https://vercel.com/docs/instant-rollback) to route traffic back to the known-good deployment. Verify the alias and deployment ID. If incompatible, maintain containment and ship a reviewed forward fix.
3. Run the [post-deployment checks](release-checklist.md), inspect errors and watch database activity. Reconcile the Git release branch and deployment controls before resuming delivery. Keep compatible additive schema changes in place.

**Application rollback leaves database migrations and intervening writes in place.** It cannot undo leaked data, invalidate credentials or restore deleted records.

## Database incident

1. Identify the failed statement, transaction state and successfully committed changes. Stop retry loops. A partially applied migration requires inspection before retry. Preserve the current state and recovery logs where safe.
2. Prefer a reviewed forward repair for schema, grants or policy mistakes. Test it on an isolated reproduction and rerun migration and security checks. Never blindly replay the full history, edit an applied file, reset a linked project or remove a table to make a check pass.
3. For data loss, choose a verified recovery point immediately before the incident. Quantify later valid writes at risk and obtain explicit approval for downtime, restore target and reconciliation. Follow the project's [Supabase backup and restore procedure](https://supabase.com/docs/guides/platform/backups). Verify separate recovery coverage for storage objects, credentials and external services.
4. Prefer validating a recovered copy in a restricted environment before cutover. Disable outbound integrations during rehearsal. Check migration versions, table counts, foreign keys, auth identities, RLS, grants, private libraries, group memberships, invite revocations and listing publication. Reconcile post-recovery-point changes, especially removals, deletions and privacy choices.
5. Select a compatible application build, confirm target configuration, reopen access in stages and repeat authorized smoke and isolation checks. Record downtime, actual loss, recovery evidence and follow-up actions. Keep incident material out of CI artifacts.
