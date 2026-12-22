# KW-2411–KW-2424 release evidence

**Decision on 22 December 2026 — hold production approval.** These observations cover the local working tree based on dca68ee. They do not attest to a committed release SHA. No deployment or hosted infrastructure change was performed.

## Observations

Local Node 26.13.1, isolated Next production builds, Chromium, temporary PostgreSQL and synthetic fixtures. Hosted CI pins Node 22.24.0. Re-run for the candidate SHA on CI.

| Work item | Evidence | Observed result |
| --- | --- | --- |
| KW-2411 structured logs | Operation contract and privacy tests | Fixed service labels and numeric fields. Unknown services rejected and sink failures tolerated |
| KW-2412 errors | Next error hook, catalogue fallback and gateway status logs | Synthetic catalogue outages produced fixed 503 events. Framework error test passed |
| KW-2413 performance | Raw sandbox events piped to scripts/operation-summary.mjs | 126 timed responses including six smoke requests. No 5xx, 429 or responses over two seconds |
| KW-2414 cost | AI reservation, estimation, retry and missing-usage tests | Estimated costs remain distinct from reserved amounts. No paid provider calls |
| KW-2415 backup | npm run test:restore | Cold PostgreSQL base at 097, WAL archive and named recovery point after 098 |
| KW-2416 recovery | Three isolated restore runs | 300, 316 and 279 ms from base copy to verification. Final entire drill took 5.70 seconds. Recovered the synthetic row and excluded its later deletion |
| KW-2417 load | npm run test:load, two warm runs | 120 requests per run, eight concurrent clients, 240 successes. p50 8 and 7 ms, p95 25 and 23 ms, p99 26 and 24 ms. 765 and 879 requests per second during these short bursts |
| KW-2418 accessibility | npm run test:e2e | 38 passed. Axe covered seven page states and both component themes. Keyboard, reduced-motion and visual checks passed |
| KW-2419 security and privacy | npm run test:db, test:recovery, test:bundle and scan:dependencies | 145 database checks, five recovery checks, 60 browser assets without privileged markers, zero advisories returned |
| KW-2420 response | [Incident runbook](incident-response.md) | Severity, escalation, containment, restoration and communications documented. Paging drill pending |
| KW-2421 controlled staging | npm run test:infrastructure | Eight checks passed including stale revision rejection and staging hook isolation. Workflow YAML parsed locally |
| KW-2422 migration validation | npm run test:migrations | Seven passed. The restore drill applied all 98 migrations and confirmed the upgraded function definition after WAL replay |
| KW-2423 rollout and rollback | API cohort and database compatibility tests | 100% to 0% returned 404 without another billing RPC. The pre-098 worker query retained its result shape after upgrade. The original backup booted with the previous function definition |
| KW-2424 release review | npm run typecheck, npm test and git diff --check | Type checks passed. 695 tests passed across 99 files. No whitespace errors |

## Privacy and limits

Reviewed the new telemetry emitters, log reader, browser build, staging revision response, hook handling and recovery fixtures. The new event schema excludes credentials, headers, paths, prompts, identities and error text. The staging revision header is unavailable in production. Existing database tests exercise revoked access, household privacy, administrative boundaries and deletion. Provider-side logs, access policies, retention and real backup contents were outside this local review.

The load fixture uses a loopback sandbox, mocked database RPCs and a single application instance. It measures a brief burst below the per-second request count limit. It cannot establish sustained capacity, hosted latency or provider cost. The restore timer excludes detection, approval, remote transfer, object recovery and cutover. Automated Chromium checks leave manual assistive technology review outstanding.

## Approval record

Before a release, attach the candidate SHA, hosted workflow run IDs, protected staging deployment ID and smoke artifact. Confirm production promotion is held independently of Git integration. Record the on-call contact and paging test, private log retention, managed backup coverage and restore timestamps, object restoration, prior application compatibility on upgraded staging, rollback artifact and representative capacity results. Obtain the release owner's recorded decision and separate explicit production authorisation. See [release operations](release-operations.md) for procedures and provisional objectives.
