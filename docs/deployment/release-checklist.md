# Release checklist

Review [release evidence](release-evidence.md) and [operational procedures](release-operations.md) before promotion.

## Pull request gates

Require all four job results on the current commit before merge. The names below identify workflow and job. Confirm the exact check contexts in GitHub before enabling enforcement. Branch protection remains unchanged.

| Workflow | Job | Required result | Artifact |
| --- | --- | --- | --- |
| Dependency advisories | scan | No high or critical npm findings | Workflow log |
| Web | check | Typecheck, unit and component tests, integration tests, production build | web-tests, JUnit XML |
| Web | browser | Isolated Chromium journeys, accessibility regression checks and local smoke rehearsal and load test | chromium-tests, JUnit XML |
| Database boundaries | database | Empty install, populated upgrades, embedded and CLI security tests, isolated WAL recovery, client secret scan | database-tests, TAP |

- [ ] Review implementation, lockfile, CI changes, new permissions and data handling. Confirm the deployment integration cannot release before approval.
- [ ] Verify every gate completed for the intended SHA. A cancelled, timed-out, skipped or missing required job blocks release. Inspect the first failing step. Uploads run on failure where possible and can contain partial results. Reports expire after seven days. Store the run ID and release decision separately.
- [ ] Check the axe scans and visual baselines. Investigate any findings before accepting changes.
- [ ] For schema changes, review the SQL and [compatibility plan](rollback-strategy.md). Include a populated fixture from the currently deployed version. Verify the old application and candidate against the upgraded staging schema.

## Staging and release

- [ ] Record SHA, deployment ID, migration versions and checksums, operator, rollback deployment, expected impact and decision criteria. Verify the [environment boundaries](environment-strategy.md).
- [ ] Confirm the recovery point and a tested restore procedure. Apply only approved pending compatible migrations to staging in order. Never run test fixture SQL against a populated project.
- [ ] Deploy the reviewed commit to staging through the approved Vercel process. Verify its hostname and SHA in Vercel. Run the smoke checks below.
- [ ] With designated staging accounts check login/logout, guest manual comparison, private save and reload, cross-account isolation, group invitation and removal, published versus unpublished homes and demo isolation. Confirm missing AI configuration still allows local calculations. Record results without personal data.
- [ ] Obtain release approval. Confirm target identity again before any manual production schema change. Apply only reviewed additive changes with a verified recovery point. Stop on drift or errors. Verify existing clients before switching application traffic.
- [ ] Release the same reviewed SHA using production-scoped settings. Confirm the production alias, run smoke checks and monitor errors, latency, authentication, database locks and quota usage. Escalate unexpected exposure, migration failures or sustained regressions immediately. Record the outcome.

## Post-deployment smoke

Run **Deployment smoke** manually from a trusted workflow revision, choosing the intended existing staging or production target. The workflow uses the matching origin variable only. Download `smoke-results` for the status summary. For an approved preview or a local operator check, substitute the canonical hostname below.

```sh
KW_SMOKE_ORIGIN=https://staging.example.invalid npm run test:smoke
```

The script makes five anonymous GET requests with ten-second per-request deadlines. It expects branded HTML at /, /login and /c/demo, a two-option demo response from /api/public/comparisons/demo and an explicit 404 from the missing comparison route. Redirects, login walls, unexpected content and timeouts fail the check. The homepage may read the configured public catalogue. No provider submissions, account writes or migrations are performed.

For a protected deployment, retain access controls. Use an authorized browser to check the same paths, status codes and content and record the automated check as blocked with manual evidence. Never put a bypass token in the URL. Public smoke cannot verify private RLS, actual build identity or live provider health. Check those separately in the appropriate environment.
