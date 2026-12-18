# KW-102 automated testing strategy

Use [KW-101](regression-baseline.md) and the [technical audit](../audits/kribwise-technical-audit.md) to distinguish demonstrated behaviour from gaps. Tests live in the existing @evolvaer/web workspace. No production database or provider credentials are needed.

## Boundaries

| Layer | Contract | Isolation |
|---|---|---|
| Vitest unit | Arithmetic, normalization, parsing, validation | Node environment and in-memory inputs |
| React Testing Library | Visible amounts, labels, controls, alerts and transitions | jsdom with component cleanup, real guest providers where possible, router and controlled library states where needed |
| Route integration | Request parsing, HTTP status, output shapes, authorization and provider failures | Import the Next handlers directly. MSW intercepts Supabase Auth and OpenAI. Mock the Node listing fetcher before DNS and keep the real parser. |
| Playwright | Rendered Next routes, guest state and navigation | Fresh Chromium context per test, one worker, no service workers, local requests only |
| axe-core | Detect new rule and selector combinations | Require zero findings on scanned pages and both themes of the component gallery, including open drawers |

Vitest disables Vite dotenv loading and blanks the three service settings. The setup fails unexpected intercepted requests even if application code catches the network error. Mocked account IDs differ by test so the process-local quota cannot bleed across scenarios. Timeout cases simulate a rejected listing fetch and an aborted model signal. They do not measure real network deadlines.

Playwright builds a temporary copy from app, lib, public and selected configuration files under the repository root. Its child receives an explicit environment and no local dotenv files. A blank Supabase URL and dummy publishable key make the catalogue unavailable before any REST call. The sample query still exercises listing cards. The browser blocks non-local requests and the extraction endpoint. The server refuses to reuse an existing listener. The temporary directory is removed on normal shutdown.

## Fixture policy

Use tests/fixtures.ts with [the financial examples](financial-fixtures.md). Keep catalogue weekly bills numeric and private bills categorical. The private Oak example deliberately omits its deposit to test unknown values. Keep expected arithmetic independent of the helpers being tested. Use synthetic HTML, reserved invalid hosts and deterministic names. Never copy real account records, bearer tokens, provider responses containing personal data or production exports.

## Blocked prerequisites

KW-101 did not establish disposable Auth accounts, an isolated migrated database or a provider sandbox. Existing production schema checks cannot establish runtime membership or privacy. Account registration and persistence, export and restore, invitation replay, sharing, removal and cross-account isolation remain blocked. Use a disposable local Supabase instance with synthetic owner, member and outsider identities before adding those assertions. Follow the [privacy matrix](privacy-boundaries.md). Keep automated model and listing requests mocked.

[Commands](test-commands.md) · [Results and gaps](test-coverage.md)
