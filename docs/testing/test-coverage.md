# KW-102 coverage and outstanding checks

18 December 2026. Clean installation in a temporary macOS workspace with Node 22.24.0 and matching Playwright Chromium headless shell. No service settings or live accounts. Local execution of the workflow commands succeeded. Hosted Linux CI has not been observed.

| Suite | Passed | What the assertions cover |
|---|---:|---|
| Domain | 25 | Weekly and contract costs, rounding, formatting, nulls, invalid records, budget bounds, listing data and topic validation |
| React | 17 | Guest bookmark, listing URL error and navigation, table totals, budget thresholds, loading and missing records, journeys, rankings, ties, deposits, bills and themes |
| API | 22 | Controlled extraction, malformed requests, bearer verification, disabled service, classification schema, unsupported topic, quota, timeout, provider failures, public demo and 404 |
| Chromium journeys | 5 | Homepage and unavailable catalogue, manual guest creation and edit in place, public example and key-free explanations, theme colours, mobile navigation |
| axe scans | 7 | Home, sample houses, compare, community, demo groups, login and signup |

**Final result** — 76 passed, 0 failed, 0 skipped. Scoped and coverage reruns are counted once. Blocked scenarios listed below are outside the executable count. Typecheck and build exited 0. The dev server returned HTTP 200 and Kribwise HTML on loopback.

Oak House costs £142 weekly and £7,242 over 51 weeks. The Mill costs £146 weekly and £6,424 over 44 weeks. Assertions confirm the £4 weekly difference, £818 term difference and seven-week gap. Private rent-only totals deliberately exclude estimates. No arithmetic discrepancy observed in these fixtures.

## Accessibility findings

The regression gate allows only the following exact route, rule and selector combinations. Both were present on the final run. A fix can remove either finding without breaking the test. Retire its exception when fixed.

| Route | Existing rule and target | Recommendation |
|---|---|---|
| / | heading-order on `a[href$="#budget"] > .plan-copy > h3` | Review heading hierarchy around the budget plan card. |
| /groups | label-content-name-mismatch on `a[aria-label="Compare The Mill"]` | Reconcile the visible Lowest total badge with the link's accessible name. |

No other violations reported in these scans. This does not establish accessibility conformance. Add manual keyboard, zoom and screen-reader review, mobile scans and modal states. No UI fixes were applied.

## V8 coverage

| Metric | Covered / total | Percentage |
|---|---:|---:|
| Statements | 606 / 2790 | 21.72% |
| Branches | 596 / 2763 | 21.57% |
| Functions | 175 / 893 | 19.59% |
| Lines | 527 / 2297 | 22.94% |

Includes TypeScript and TSX under apps/web/app and TypeScript under apps/web/lib, including unvisited modules. Browser execution, CSS, SQL and shared packages are outside these percentages.

## Limits and follow-up

- **Blocked** — account creation, provider login, authenticated saves, backup round trips, actual published feed, group invitation and sharing permissions, membership revocation and cross-account RLS need a disposable backend. Login and signup scans exercise preview forms only.
- **Unverified** — live upstream behaviour, DNS and redirect handling, real timeout duration, other browsers, full profile flows and paid model quality. API tests stop at mocked service boundaries. Add controlled network transport fixtures before expanding importer coverage.
- **Initial failures** — an ambiguous Weekly selector matched two buttons and was scoped to the cost control. Strict zero-violation scans exposed the two recorded findings. A cached Turbopack port error required setting aside generated cache and rebuilding with loopback support. The clean Node 22 run succeeded. npm reported a transitive whatwg-encoding deprecation and install-script policy warnings for fsevents and MSW. Node 26 also emitted a localStorage warning. No install-policy changes were made.

See [strategy](testing-strategy.md) and [commands](test-commands.md) for reproduction.
