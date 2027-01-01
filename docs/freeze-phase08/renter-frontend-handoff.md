# Renter frontend regression and handoff

Client roadmap phase 9. Application baseline `a238c61530a618ce82bdff89f854ffc9ee1de414` on local main. This addendum preserves the earlier Phase 08 evidence. Only tests and documentation changed in this pass.

**Decision** — Freeze the current renter frontend for the professional workspace handoff. No unresolved frontend regression was reproduced in the checked journeys. Keep production approval blocked pending the live and device checks below. Resume renter changes for confirmed defects or approved scope changes.

**Next task** — Review landlord and agent dashboards and portfolios against the existing claim states. Preserve the renter navigation, keep property editing and contact previews gated, and rerun the role-switching and renter regressions before accepting the professional work.

## Scope

| Journey | Implementation reference | Validation |
|---|---|---|
| Discover, onboarding and navigation | `550b16b`, `67a3a7c` | Disabled Living routes to Budget. An unavailable catalogue offers retry. Location removal preserves other filters. |
| Pulse, Saved, Compare and Budget | `b5c456c`, `facbdd5`, `01eb1e3`, `a877902` | Account changes, restored filters, saved example shortlist, weekly costs, period switching and invalid links. |
| Community, Groups and private household | `1aba599`, `0973929` | Room isolation, draft boundaries, household costs and reminder settings. |
| Kriby and accessibility | `771c97d`, `36babd2` | Opt-in profile budget, keyboard tabs, dialog focus, reduced motion and automated accessibility checks. |
| Property contact | `ab5263c`, `9132428`, `2954c26`, `a238c61` | In-memory messaging, simulated calling, calendar, two-party rescheduling, reminders and shortcuts on example listings. |

## Local evidence

Darwin arm64, Node 26.13.1, npm 11.20.0. Commands use the repository's installed dependencies. The browser server builds an isolated Next.js copy with synthetic preview settings. The local catalogue returns 503 by design. Chromium intercepted external requests. No production accounts, migrations or deployments were used.

| Directory | Command | Result |
|---|---|---|
| apps/web | `npm run typecheck` | Passed |
| apps/mobile | `npm run typecheck` and `npm test` | Passed, 21 tests in 5 files |
| apps/web | `npm test` | Initially 948 passed and 4 failed. After updating the stale welcome expectations, 952 passed in 132 files. Live integration suites excluded. |
| root | `npm run test:bundle` | Initial sandbox build stalled and was stopped. Isolated retry passed. Checked 72 assets with a public positive control and no privileged canary markers. |
| apps/web | `npm run test:e2e -- --update-snapshots=none` | Initial run of 190 cases took 2.2 minutes. 186 passed, 1 voting locator failure, 3 finance fixture skips. Existing screenshots unchanged. |
| apps/web | `npm run test:e2e -- --update-snapshots=none -g 'mobile housemate vote' --repeat-each=3` | All three repetitions passed after correcting the locator. |
| apps/web | `KW_FINANCE_SMOKE=1 npm run test:e2e -- --update-snapshots=none -g 'estimated housing cards\|private move-in breakdown\|mobile affordability sliders'` | All 3 fixture-only cases passed. |
| apps/web | `node tests/living-smoke.mjs` | Passed simulated signed-in My Home, tenancy, expenses, vault, notification and pricing journeys. |
| apps/web | `node tests/groups-smoke.mjs` | Initially timed out at Cancel on the agent mobile editor. Full rerun passed landlord and agent Studio, onboarding, account switching, Groups at 320/390/1280px and housing intentions. |

Across the initial run and targeted retests all 190 distinct browser cases passed. The voting repetitions count as one case. There was no single uninterrupted 190-pass run.

The cross-page layout tests exercised 37 routes in both themes at 320, 390, 760, 761, 1024 and 1440 CSS pixels. Automated accessibility checks ran at 375px dark and 1280px light. The viewing workspace has separate mobile and desktop Chromium tests.

## Corrections

- `apps/web/tests/components/welcome.test.tsx` now verifies the Budget fallback and absence of disabled My Home links, including malformed goals. The old assertions expected the superseded Profile redirect.
- `apps/web/tests/e2e/browser.spec.ts` scopes voting to the main landmark. A local Chromium inspection found one visible section inside main and one transient hidden copy outside it. All vote totals, selection and reload checks remain in place.
- `apps/web/tests/pulse-smoke.mjs` opens Review when the mobile editor steps are visible before pressing Cancel, then verifies the composer closed. Desktop retains its direct Cancel path.

## Release boundaries

Keep the viewing preview off in production. The two perspectives share one browser session. Real contact needs verified representation, server-enforced participant access, call consent, booking conflict controls and durable reminders. See [property contact](../specifications/property-contact.md). The account-private mobile checklist is separate from booking.

Live catalogue, authenticated multi-account access, storage, delivery, production RLS and native device behaviour remain outside this evidence. Require isolated staging and manual keyboard, screen-reader and physical-device validation before release. The client code freeze does not authorise deployment or paid services.
