# FE-5.4 • Frontend regression review

Application baseline `70004c2` on main. This review changes browser selectors and documentation only. The existing design, routes, feature defaults, authorisation and database remain unchanged.

## Reproduction

Run `npm run typecheck` and `npm test` at the repository root. Run the following sequentially from `apps/web` because the isolated builds share loopback port 34821.

```sh
../../node_modules/.bin/playwright test
KW_FINANCE_SMOKE=1 ../../node_modules/.bin/playwright test --grep 'estimated housing cards|private move-in breakdown|mobile affordability sliders|public example and missing|Homes passport at|private weekly contributions on /compare|mobile commute keeps|breakdown keeps charts'
node tests/groups-smoke.mjs
node tests/living-smoke.mjs
node tests/area-guide-smoke.mjs
node tests/api-smoke.mjs
```

## Findings

The first default Chromium run passed 135 cases, skipped three flag-dependent cases and failed six strict locator checks. Text, alt text and CSS selectors matched additional elements, including gallery thumbnails. The revised tests use accessible headings and images and scope controls to the main landmark. They retain the expected calculations, keyboard actions, visibility checks and accessibility assertions. All six cases passed alongside the three True Cost cases in the separate flag-enabled build.

## Scope limits

The clean Next.js builds use synthetic or unavailable services. Catalogue 503 responses exercise recovery. No production accounts, private records, live payments or production infrastructure were used. Chromium viewport emulation and axe do not establish physical device, Safari, Firefox or screen reader compatibility. The next integration review should check those environments and independently verify live service permissions and data isolation in authorised staging before release.

A second default run passed 139 cases, skipped the same three and exposed two further intermittent selector failures in the commute and comparison hero tests. Repeated Chromium navigations to `/compare` showed a second hero under a streamed `div#S:0` outside `main` on two of five loads. The tests now target both controls within the main landmark. No retry, snapshot update or assertion removal was needed.

## Local verification

| Check | Result |
| --- | --- |
| Web type checking | Passed |
| Vitest | 823 passed across 112 files |
| True Cost enabled | 9 passed, including 3 fixture-only cases |
| Groups | All tabs passed at 320, 390 and 1280 px |
| Living | Keyboard, exact pence, desktop, vault and notification checks passed |
| Area guide | Conversion, sources, accessibility, layout and missing route passed |
| API portal | Six synthetic requests and mobile layout and keyboard checks passed |
| Final default Chromium run | 141 passed, 3 fixture-only skips, 0 failures |

All 144 distinct browser cases passed across the two configurations. The local frontend regression gate is complete. Production approval remains open.
