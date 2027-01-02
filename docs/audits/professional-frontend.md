# Professional web frontend audit

2 January 2027 · Application snapshot `main` at `1d92001` · Local Chromium

**Decision — proceed to backend development. Hold public release.** Landlords and agents can navigate the preview. The three original layout findings are tracked below. A working preview does not demonstrate live delivery, publication, ownership, or isolation of production accounts.

## Runtime evidence

The signed-in test builds Next.js locally with the flags in `apps/web/tests/browser-server.mjs`. Chromium intercepts Supabase requests with synthetic identities and fixtures. The test server deliberately lacks the live catalogue configuration, and catalogue 503s appeared in the logs. The browser used fixture listings. No production records, live delivery or publishing were tested.

| Journey | Result and evidence | Boundary |
| --- | --- | --- |
| Role and onboarding | Both roles reached the correct workspace from onboarding step 3. Access errors, unknown roles, account switching and professional group redirects passed in `tests/groups-smoke.mjs`. | No real signup, email verification or staff approval. |
| Dashboard navigation | [Landlord](professional-dashboard/landlord-1280.png) and [agent](professional-dashboard/agent-320.png) each opened all seven destinations at 320px dark and 1280px light. No horizontal page overflow or group links on those paths. Dashboard also checked at 390px. | The new checks cover route entry, not every operation for both roles. |
| Portfolio and review | Verified and pending claims, missing catalogue records, agent claim submission and revoked claim filtering passed. [Portfolio](professional-dashboard/portfolio-1280.png) | Claims and contributor review confer no editing or publishing rights. |
| Listings | Both roles reached the feature-gated editor. Landlord flow covered room terms, photos, review, tenant preview, resume and account change. [Tenant preview](professional-listing/listing-tenant-320.png) | In-memory drafts. Photos do not survive leaving the editor. |
| Messages and viewings | Both roles opened the correct tab. Landlord preview covered request, confirmation, rescheduling, message filters and editable replies. [Inbox](professional-dashboard/enquiries-320.png) · [Calendar](professional-dashboard/viewings-320.png) | The test toggled perspectives in a single simulated session. No two-account delivery or slot locking. |
| Analytics | Both roles opened the page. Landlord comparison controls and scoped accessibility scans passed in both themes at 320px and 1280px. Renter access was rejected. [Analytics](professional-dashboard/analytics-1280.png) | Simulated linked conversions. Live attribution and cohort privacy require server validation. |
| Pulse | Both roles completed draft, simulated publication, preview, and withdrawal. [Studio](professional-dashboard/studio-320.png) | Local simulation. Real authority, uploads, expiry jobs and engagement were not exercised. |
| Profile and notifications | Both roles edited and cleared a private business preview and opened display-name editing. Both reached the expanded delivery preferences via settings. [Settings](professional-dashboard/settings-agent-1280.png) | No live writes. Business card clears on navigation. |

## Frontend findings and follow-up

1. **Launcher clearance — resolved in tested layouts.** The [dashboard](professional-dashboard/landlord-1280.png) and shared inbox reserve a desktop margin and a separate [mobile slot](professional-dashboard/viewings-320.png). Signed-in Chromium checked focus and pointer actionability after scrolling the claim selector and calendar control. Web type checking, 1,016 unit tests, groups smoke and 20 selected Playwright tests passed locally with synthetic accounts. Physical devices remain untested.
2. **Theme follow-up — inbox resolved.** Messages and Viewings now share the landing palette across account states. See [mobile enquiries](professional-dashboard/enquiries-320.png) and [desktop calendar](professional-dashboard/viewings-1280.png).
3. **Professional navigation.** Signed-in landlords and agents get Home, Browse, Pulse, Inbox and Profile. Local opens Community when Pulse discovery is disabled. Inbox opens Messages and stays selected for Viewings. The mobile active marker and keyboard outline use royal blue in light mode and yellow in dark mode. The primary menu also marks the current destination. This changes navigation only. Preview flags and access controls still apply.

**Local listing preparation.** The original 404 was caused by an unset feature flag. Set `NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED=true` in the ignored `apps/web/.env.development.local` for local development. The example defaults to false. Remove that line or set it to false and restart Next.js to disable the preview. No production setting changed.

Open [Prepare a listing](http://localhost:3000/professional-listings/new) from a landlord or agent account. Enter a title under Details, choose Keep draft in this tab, then return to the dashboard to resume it. Reloading the page, switching roles or signing out clears drafts. Photos stay outside the draft. The preview provides no live publishing or persistent listing management.

The local development route returned 200 and showed a sign-in prompt with zero editors in an anonymous Chromium session. All 20 focused professional listing and dashboard unit tests passed. The signed-in smoke suite passed a local production build and verified create, resume and refresh expiry for synthetic landlord and agent sessions at 320px and 1280px. Client-side access checks do not establish production authorization.

## Before live use

Start with a server-side permission matrix for account role, contributor review, listing claim, representation, expiry and revocation. Test cross-account denial, concurrent claims and revoked representation before enabling writes. Then address private draft and media persistence, participant-specific messaging, atomic appointment changes, delivery preferences, Pulse lifecycle and permission-aware analytics. Keep private verification evidence out of public business profiles.

## Reproduction

Run from `apps/web` with existing dependencies. Use the same local port sequentially for the two browser runs.

- `npm run typecheck` passed. `npm test` passed all 1,016 tests in 138 files.
- `KW_DASHBOARD_SCREENSHOTS=/tmp/kw-pro-audit node tests/groups-smoke.mjs` passed, including a local production build, scoped axe checks and 28 navigation checks from `tests/professional-navigation.mjs`. Create the screenshot directory first. The seven paths are listing preparation, messages, viewings, analytics, profile, notifications and Studio.
- `../../node_modules/.bin/playwright test tests/e2e/browser.spec.ts -g 'professional analytics is role-gated|Viewing calendar and inbox|Viewing availability|Messages gives guests|Contact shortcuts|Property contact preview|guest mobile header Messages|onboarding guest reviews|onboarding shortcuts open Pulse'` passed 15 selected tests.
- No full Playwright run, physical devices, Safari, Firefox, screen reader testing, production security assessment or database migration execution. The screenshots linked above are representative, not a visual-diff baseline.

## Inbox verification

Web type checking, 1,016 unit tests and the signed-in groups smoke suite passed locally. Both tabs passed scoped axe, card colour and horizontal overflow checks at 320 and 1280 pixels in light and dark mode. Ten Playwright guest, calendar and contact regression cases passed. Catalogue 503s used the existing fixture fallback. Preview permissions and storage are unchanged.

## Navigation verification

Local type checking and 1,017 web unit tests passed. The synthetic Chromium smoke suite passed 28 professional route checks across two roles and two widths, including keyboard entry to Inbox at 320px and selection on both inbox routes. Six additional guest and mobile Playwright cases passed. [Mobile Inbox](professional-dashboard/enquiries-320.png) shows the separate Kriby launcher. Physical devices and production accounts were outside this check.
