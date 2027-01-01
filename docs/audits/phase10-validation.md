# Phase 10 · Integrated validation and beta decision

**HOLD · 1 January 2027 · main ad661a0 plus local Phase 10 changes.** No release, hosted database change, customer data access or provider traffic. Local tests establish individual boundaries. A complete multi-account browser journey backed by real services remains unverified. The release criteria remain open.

## Inventory and evidence matrix

Scope follows the [Phase 08 inventory](../freeze-phase08/frontend-implementation-inventory.md), [dependency register](../freeze-phase08/backend-dependency-register.md), [release gates](../freeze-phase08/release-blocking-defect-list.md), professional portfolio, housing intentions and Pulse specifications, and phase09a through phase09h in docs/specifications. The [09H staging gate](../specifications/phase09h-operational-readiness.md) still applies. Earlier reports are historical evidence only. The tests below use the present checkout. All paths in the web column are relative to apps/web/tests. B denotes e2e/browser.spec.ts, C denotes components, D denotes infra/tests/rls.test.mjs including phase10.mjs. Each row is partial until its last column closes.

| Gate and requirement | Executed local evidence | Outstanding release evidence |
|---|---|---|
| 10.01 accounts and onboarding | B guest review, recovery, privacy and failed saves. groups-smoke.mjs professional onboarding, invitations and renter fallback | Fresh tenant, landlord and agent sessions through hosted auth, role switch and session expiry |
| 10.02 representation and property management | C/portfolio, claim-panel, D verified agent and revoked role | Real claim approval, concurrent claims, revoked authority during upload. Keep edits gated |
| 10.03 intentions and matching | groups-smoke draft recovery, priority and group review. D account isolation and evaluation below | Verify client and RPC parity, including unknowns, timestamps and geographical constraints |
| 10.04 create, process, publish | pulse-smoke.mjs via groups smoke for both professions. D agent draft, upload metadata, synthetic completion, queued worker, replay | Real signed storage, photo and video bytes, FFmpeg, deferred publication, interrupted upload and restart |
| 10.05 discover, view, details | B grouped feed, accessible viewer, passport and gallery. D second account, ordered pages and restriction | Actual media, mobile playback, revoked links, cache and signed derivative delivery |
| 10.06 save, watch, price and comparison | D save and unsave through RPC, saved filter, watch replay and changed rent. C/property-watching, legacy-sharing, B comparison and finance | One continuous journey through price event, deduplicated notification, comparison and group share |
| 10.07 Groups and Community | groups-smoke at 320, 390 and 1280 px. B chat, invitations, community voice review. D member isolation and moderation | Concurrent real members, remove a member mid-session, verify no late disclosure |
| 10.08 Living, Budget, Kriby | living-smoke.mjs exact pence, vault UI and notifications. B three finance cases, private inputs, typed and dictated search. D household and AI policies | Storage policies, actual AI limits, delivery and device assistive technology |
| 10.09 notification and professional analytics | C/notification-centre, professional-analytics, B responsive role gate. D watch, analytics isolation and operator denial | Provider retries and cancellation, aggregation suppression, no fabricated conversions |
| 10.10 withdrawal and expiry | Studio withdrawal preview, D expiry, restricted moderation, revoked publisher and lifecycle worker | Time-bound URLs and physical retention cleanup including derivatives, backups and caches |
| 10.11 security and reliability | D account boundaries, administrative controls, rate limits, stale lease and duplicate replay. Migration, recovery, restore and bundle checks | Managed roles, API limits under shared load, deployment rollback, outage exercise and security sign-off |
| 10.12 native and accessibility | Mobile typecheck and tests, Chromium narrow layouts, keyboard, reduced motion, focus and axe | iOS, Android, Safari, actual screen readers, contrast and media controls in both themes |

## Execution ledger

macOS arm64, Node 26.13.1, Next 16.4.6. Clean temporary Next builds with stub or absent provider credentials, loopback Chromium, disposable embedded PostgreSQL with synthetic staging catalogue. No external load. Run at repository root with KW_SUPABASE_CI and KW_GENERATE_TYPES unset. Commands below use npm run unless indicated. Counts include nested assertions as the runners report them.

| Command | Observed result |
|---|---|
| typecheck, npm test | Passed. 127 files, 921 tests. Initial 4 failures in 915 due to outdated library mocks and nine-category expectation. Updated RPC fixtures and 13-category check, 915 passed before six new media cases. Node warned about experimental localStorage |
| test:e2e | Initial 149 passed, 1 failed, 3 skipped. Two runs exposed different unscoped Homes selectors. Scoped both tests to main. Final default run 150 passed, 3 finance skips |
| KW_FINANCE_SMOKE=1 npm run test:e2e -- -g 'estimated housing cards\|private move-in breakdown\|mobile affordability sliders' | All three opt-in cases passed in a separate build |
| cd apps/web and run node tests/groups-smoke.mjs then node tests/living-smoke.mjs | Both passed. Synthetic UI and local state. Catalogue 503 responses expected with unavailable provider configuration |
| test:mobile, test:infrastructure, check:openapi, test:research | Mobile typecheck and 19 tests, 15 infrastructure tests, specification check, 9 research tests and six experiment replays passed |
| test:db | Initially 152 passed with 3 skipped. Stronger publish test failed with SQLSTATE 42702. Final 153 passed, 3 skipped. Skips cover Storage API permanent version removal, bucket versions/delete markers and reviewer policy |
| test:migrations, test:recovery, test:restore, measure:queue | 10, 5, 1 and 1 passed respectively. WAL marker restored with 121 migrations, 313 ms restore-and-verify inside a 5.61 s test. No hosted RPO or RTO inferred |
| test:bundle | 69 assets passed marker check with public control. Browser, mobile and load suites preceded final server-only media changes. SQL, bundle, typecheck and web unit/integration checks repeated after them |

### Performance and reliability

Run /usr/bin/time -l npm run test:load. Next sandbox rents endpoint, one result, fresh request keys, 15 calls per client, one warm server and quota window after six portal requests. First stress run stopped at HTTP 429. Harness now counts 429 only in stress, still fails on other unexpected responses or zero successes. Final result follows. Milliseconds and throughput use successful requests, including elapsed time for throttled requests in throughput.

| Concurrent clients | Accepted | 429 | p50 / p95 / p99 ms | Accepted per second |
|---|---:|---:|---|---:|
| 1 | 15 | 0 | 2 / 20 / 20 | 225 |
| 8 | 120 | 0 | 7 / 9 / 12 | 1243 |
| 24 | 59 | 301 | 14 / 29 / 34 | 504 |

No other response failures observed. Stress rejection rate 83.6%. Peak RSS reported for the command including build was 1,334,902,784 bytes. This short burst mixes quota exhaustion and concurrency. It cannot establish capacity. Extraction queue with 50,000 synthetic rows measured 0.019 ms / 10 blocks due and 0.004 ms / 3 blocks expired. Separately, two worker connections claimed 40 unique push jobs and settled them in 5.459 ms total, roughly 7,327 database acknowledgements/s. Backlog 41 to zero pending, 40 succeeded and one intentionally dead-lettered after two lease expirations. Stale token rejected. No actual push traffic. Simulated lease loss differs from killing a transcoder.

A staging soak must record concurrent feed reads, uploads and playback, time to first frame, cache hits, worker restarts, queue age, CPU, memory, database saturation and provider errors at expected beta mix and peak. Agree thresholds before running. Rehearse restore and rollback against isolated copies with app version N and N−1. Pause publishing and workers before rollback, preserve pending jobs and repair forward. Reverting 121 alone would restore defective functions. No staging drill executed.

### Matching and responsible use

D uses two synthetic listings from infra/staging/catalogue.sql and private tenant intentions in infra/tests/phase10.mjs. Oak costs £142 weekly, equivalent to 61,533 monthly pence rounded once using 52/12. The ordered fixture checks exact price, one penny below, Chester versus Manchester, case, alternate location, six bedrooms, excluded garden, soft preference, unknown parking, changed rent and delisting. **11/11 eligibility decisions** under this policy. Unknown parking remains visible with an explicit unknown label. This requires product review for safety or accessibility essentials. Published listing availability remains unknown. Two overlapping intents produce one Oak status and pick the stronger preference. **1/1 pair ordered correctly** ahead of the newer Mill, including cursor traversal. 100 sequential feed calls after expiring the second listing gave 0.109/0.189 ms p50/p95. These are small deterministic checks with no trained-model accuracy or demographic parity inference.

Exact area strings disadvantage aliases and boundary locations. Sparse data may hide accessibility limitations. Strict rent excludes bills and can affect lower budgets disproportionately. Review matched pairs by region, missingness, price band and access needs with consented data. Compare fixture and live logic before enabling targeting. Never infer protected characteristics from location.

## Defects, controls and release gates

| Severity | Finding and disposition |
|---|---|
| High, locally retested | Draft key replay hid an ambiguous publish timestamp. 121 separates timestamp variables, locks publication, checks media state and handles conflicting keys. D now uses distinct keys, checks stored publication, worker acknowledgement, second account visibility and revocation |
| High, locally retested | 119 joined every intent and skipped cursor entries. 121 picks one eligible intent, sorts on preferences within seen groups and pages in rank order. Recheck changing order and broader location rules in staging |
| High, locally retested | Worker lacked schema access and definer identity checks failed. 121 scopes access to the worker role, validates leases and caps reclamation. Media worker uses the outbox aggregate ID. Generic reconciliation leaves unhandled jobs queued. Test service grants again on managed PostgreSQL |
| High, locally retested | Upload key extension differed between worker and route. Confirmation could reset published metadata. Routes and SQL now bind account/status/media, MIME, size and digest. Playback refuses original fallback and uses private no-store redirects with a requested TTL capped at 60 seconds and remaining lifetime minus one second. Mocked signing only |
| High, open | Studio calls publish immediately after confirmation while processing is asynchronous. Discovery RPC still returns empty media. Hold live publishing until readiness polling, media projection, ISO contract parsing and end-to-end playback succeed. Real FFmpeg unavailable locally. Test WebM, MP4, QuickTime, JPEG, PNG, WebP and AVIF including malformed, truncated and excessive inputs |
| High, open | 30 s leases can be shorter than the 120 s encoder timeout. Require renewal and fencing of derivative writes, retry and orphan cleanup. Validate suspended publisher and scheduled release races, already-issued URL lifetime and storage policy enforcement. No signed URL revocation guarantee |
| High, open | Delivery handlers for generic jobs need actual provider acknowledgement. Monitor pending age, preserve backlog, exercise failure and replay, verify alert routing, admin permissions and rollback before beta |
| Medium, open | Fixture and SQL matching can differ. No sign-off for unknown mandatory needs, assistive use or device compatibility. Limit to internal synthetic review until assessed |

## Accessibility and moderated usability plan

Chromium axe assertions passed on home, sample houses, Compare, Community, Groups, login and signup. Additional keyboard, reduced-motion, focus restoration, theme and responsive tests passed. Automated checks cover only rendered states. No participant feedback collected.

Use consenting participants and disposable accounts with synthetic listings. Observe without coaching. Record completion, time, errors, assistance, confidence 1–5 and one improvement per task. Avoid personal addresses, credentials and recordings by default. Stop on unexpected private data. Repeat keyboard-only, 200% zoom, VoiceOver/Safari and TalkBack/Android with reduced motion. Check visible focus, accessible names, contrast, announcement of errors, pause, captions and return focus.

1. Tenant sets a strict budget, finds a status, explains unknown access, pauses it, saves directly, inspects details, compares, shares with a household and mutes alerts. Check if they can distinguish private and shared information.
2. Landlord selects a verified home, adds an accessible photo, recovers from interruption, confirms processing, publishes and withdraws. Verify a second session loses access.
3. Agent attempts a pending claim, switches to an authorised listing, adds a short clip, reviews expiry and aggregate analytics, then loses representation. Verify denial without household data.

**Next approval** — keep public flags disabled. Close the asynchronous upload-to-viewer path first. Then run an isolated staging rehearsal with separate publisher, tenant, removed member and operator accounts through price change, withdrawal, seven-day expiry and cleanup. Attach sanitized logs, device results and rollback evidence before reconsidering beta.
