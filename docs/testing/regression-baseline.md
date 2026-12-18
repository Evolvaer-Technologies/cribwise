# KW-101 · Kribwise regression baseline

18 December 2026 · main · `a6c8c06e972dd93163b834bd4e3e0a17af196eee`

At entry the only untracked file was the [technical audit](../audits/kribwise-technical-audit.md). No tracked changes. Rechecked the route tree, source, SQL and build against that revision. The separation between simulated interactions, personal library and private groups holds. One audit correction concerns currency precision in [financial fixtures](financial-fixtures.md).

[Routes](route-inventory.md) · [Access matrix](privacy-boundaries.md) · [Design captures](design-baseline.md)

## What was exercised

Passed means the specific check in the row succeeded. Partial means only part ran. Blocked means a required isolated service or account was unavailable. Not tested means no runtime check. Failed would indicate a tested expectation was missed. Source inspection alone earns no pass. Only synthetic guest and bundled sample data were used.

| # | Workflow | Status | Observation and remaining scope |
|---|---|---|---|
|1|Homepage and navigation|Passed|Loaded the sample hero and activated a Houses link, reaching /houses. Other navigation paths outside this check.|
|2|Registration and login|Blocked|/signup returned 307 and /login showed unavailable preview. No isolated Auth provider for registration, verification or login.|
|3|Onboarding and profile|Partially verified|Saw step 1 of 4 and guest Renter profile. No completion, map service or account save tested.|
|4|Published catalogue|Blocked|Demo listings rendered. No staging REST feed to verify publication, ordering or withdrawal.|
|5|Search and filters|Partially verified|/houses?q=xxxxnoresults offered Show all houses. Positive matches, sorting and combined filters untested.|
|6|Listing extraction|Partially verified|POST {} to /api/extract returned 400. No live listing fetch or successful extraction.|
|7|Manual entry|Passed|Entered Fixture A and Fixture B in /create, rents 142 and 128 and weeks 51 and 44. Advanced four steps and saw both names, rents and terms in the result.|
|8|Guest comparisons|Partially verified|Creation opened guest detail with refresh warning. Edit, recovery, decisions and loss after reload untested.|
|9|Authenticated comparisons|Blocked|No isolated account library for create, read, update or delete.|
|10|Saved properties|Partially verified|First sample save button reported aria-pressed true after activation. Cross-page and account persistence untested.|
|11|Export and restore|Blocked|Account required. No backup file generated or imported.|
|12|Budget calculations|Partially verified|Seven fixture assertions passed. /budget showed £130 and 0 of 3 within budget. Slider, estimates and persistence untested.|
|13|Private group creation|Blocked|No isolated authenticated owner.|
|14|Group invitations|Blocked|No two-account test of expiry, reuse or revocation.|
|15|Group sharing|Blocked|No private group to inspect copied fields or removal.|
|16|Community|Partially verified|First demo like label changed from 24 to 25. Compose, media, bookmarks and replies untested.|
|17|Voting and messaging|Partially verified|Submitted synthetic chat text and saw it on /groups. Saw seeded votes on /compare. Did not cast a ballot.|
|18|AI questions|Blocked|Unconfigured POST /api/comparison-question returned 503. No live classification attempted.|
|19|Deterministic explanation|Passed|/compare local preview named The Mill at £6,424, £461 below Victoria Court, with a seven-week term difference. Other topics untested.|
|20|Theme switching|Passed|On /my-comparisons selected Dark, Light and System and verified root attribute and computed background. See design record.|

## Environment and checks

Node v26.13.1, npm 11.20.0, macOS. Root npm workspaces apps/* and packages/* contain apps/web (Next App Router), packages/contracts and packages/design-tokens. Root dev, build, start and typecheck delegate to @evolvaer/web (next dev, next build, next start, next typegen && tsc --noEmit). Root check:apple runs scripts/check-apple.mjs with optional local environment. No behavioural test script. GitHub Actions web.yml runs checkout, setup-node 22 with npm caching, npm ci, typecheck and build on pushes and pull requests with read-only contents permission.

Public settings NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY enable Supabase. Optional server-only OPENAI_API_KEY enables classification with Auth. All three explicitly blank for checks, telemetry disabled. No local secrets copied to the isolated build.

| Command or check | Result |
|---|---|
|npm run typecheck|0. Generated route types and compiled without diagnostics.|
|npm run build in workspace|143. Stalled at Turbopack compile for over two minutes and was deliberately terminated. Cause unconfirmed.|
|npm run build in temporary git archive HEAD|1 with external node_modules symlink. Turbopack could not resolve next/package.json outside the temporary root.|
|npm run build after copying installed node_modules inside archive|0. Compiled, TypeScript complete, 22/22 static pages generated. No build warnings observed. No package installation.|
|npm run start --workspace @evolvaer/web -- --hostname 127.0.0.1 --port 34567|Ready. Served sample checks. Stopped intentionally with Ctrl+C (130).|
|Temporary Node browser checks and HTTP probes|0 on final runs. Fresh cached Chrome headless shell, external DNS restricted. macOS CVDisplayLink warnings. Initial IP navigation produced ERR_NAME_NOT_RESOLVED under resolver rules. Repeated via localhost and replaced initial blank captures. Browser stopped intentionally (130). Public API demo returned 200 and unknown ID 404.|
|Node fixture command in financial record|0. No assertion failures.|

## Handoff

README manual instructions cover /c/demo, creation, editing, temporary estimates, review resets, backup and second-account isolation, group invites and sharing, OAuth callback configuration and Apple retries, onboarding metadata, publishing two listings and checking rankings, plus a signed-in question with a £145 cap. Use disposable staging only. Apply infra/migrations/001_private_groups.sql, 002_published_listings.sql and 003_account_library.sql before those checks.

No functional mismatch established in the narrow checks above. Known source limitations include first-page-only catalogue reads, temporary social interactions, invalid library records potentially blocking the entire load and per-process AI throttling. Next run the access matrix and backup round trip on disposable accounts, test successful import against controlled HTML and exercise configured AI with synthetic text. Repeat on CI Node 22 and physical devices before using these results as release evidence.
