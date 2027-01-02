# Client-facing frontend audit · 1 January 2027

**Client web design freeze** at `77a5a13` on main. Preserve this renter baseline during landlord and agent frontend work. Continue to address defects and accessibility regressions. Release approval remains pending live integration and device validation.

The original review below covered `249cd08`. The follow-up retested the signed-in client routes after fixing the Community label.

## Current navigation · 2 January 2027

Signed-in renters open Messages from the header or menu. The fifth mobile destination is Profile. Landlords and agents have an Inbox shortcut for both Messages and Viewings. See the [web freeze and walkthrough](../frontend-freeze.md). The screenshots and results below describe the earlier baseline.

## Finding Messages at the original checkpoint

At this earlier checkpoint renters could select Messages in the desktop header, mobile tabs or menu. Previously the feature flag hid all navigation, mobile used the label Inbox and bookings could take precedence over messages. The new `/messages` route selects conversations first. The original `/viewings` preview still handles reminder links and calendar-first entry. The account-aware header and menu use the existing session. No new account, database, API or deployment settings were added.

| Chromium viewport | Signed-in shortcut | Screenshot |
| --- | --- | --- |
| 320 × 850 dark | Bottom right, 64 × 59 px | [Mobile](kw-msg-320.png) |
| 390 × 850 light | Bottom right, 78 × 59 px | [Mobile](kw-msg-390.png) |
| 1280 × 850 dark | Header, 133 × 44 px | [Desktop](kw-msg-1280.png) |

All three clicks reached the selected Messages tab. Guest navigation omits Messages. Direct guest access to `/messages` offers login. The separate, labelled `/viewings#messages` example and `/houses/demo-oak` contact preview remain available in development and fixture builds. Their in-memory data clears on refresh. With previews disabled the authenticated route explains that messaging is unavailable. This is a UI boundary only. It provides no live delivery, calling, persisted bookings or cross-account access controls.

## Verification

From `apps/web`, run these checks sequentially. The browser suites build isolated Next.js copies and share a loopback port. No production environment files or data are required.

| Command | Observed result |
| --- | --- |
| `npm run typecheck` | Passed after correcting the optional initial tab type |
| `npm test` | 960 passed across 133 files |
| `npm run test:e2e -- --timeout=16000` | 188 passed, 3 disabled by finance configuration |
| `KW_FINANCE_SMOKE=1 npm run test:e2e -- -g 'estimated housing cards\|private move-in breakdown\|mobile affordability sliders\|Messages gives guests\|Viewing calendar'` | 6 passed including the 3 skipped cases and 3 repeat checks |
| `node tests/living-smoke.mjs` | Passed synthetic My Home, vault, expense, notification and checkout-state journeys |
| `node tests/groups-smoke.mjs` | Passed synthetic group tabs, role transitions, housing intentions and Studio checks |
| From `apps/mobile`, `npm run typecheck` and `npm test` | Passed type check and 21 tests across 5 files |

The full suite preceded a narrow-screen CTA spacing adjustment, removal of an unused tab definition and one additional component test. The final build passed the six targeted browser checks, smoke suites, component tests and viewport review. The combined browser runs covered 191 distinct cases. Catalogue 503s in these fixtures exercise unavailable-service behaviour.

### Signed-in renter check

[Recorded measurements and axe targets](viewport-results.txt). A one-off Playwright sweep used the isolated living-smoke build with a synthetic session, intercepted Supabase calls and a renter contributor profile. Unmodelled data calls returned empty arrays. Each viewport started on the homepage and clicked Messages. For each route the check recorded status, heading, document overflow, quick-link overflow and axe violations. Pulse was checked after its heading appeared, since an earlier scan measured its loading state.

All 51 combinations returned HTTP 200 with no document overflow or horizontally clipped mobile links. 49 had no automated axe violations. This measurement covers the rendered states only.

| Area | Routes |
| --- | --- |
| Discovery and decisions | `/`, `/houses?sample=1`, `/houses/demo-oak`, `/pulse`, `/intentions`, `/saved`, `/compare`, `/my-comparisons` |
| Social and household | `/community`, `/groups`, `/budget`, `/my-home` |
| Account and contact | `/notifications`, `/profile`, `/onboarding`, `/messages`, `/viewings` |

## Contrast retest at `77a5a13`

The signed-in Community feed applied its general link colour to the Discover button. Its dark-mode text measured 2.82:1 against royal blue. Styling the child spans alone failed the signed-in retest because the parent also had the wrong colour. Excluding the button from that rule in `apps/web/app/community/community.css` restored white on #304FFE (5.71:1). The signed-in regression in `apps/web/tests/groups-smoke.mjs` checks both themes at 320 and 1280 px.

From `apps/web`, `npm run typecheck`, `npm test` (960 tests) and `node tests/groups-smoke.mjs` passed after the correction. The [repeated signed-in Chromium sweep](viewport-retest.txt) returned HTTP 200, zero page overflow, no clipped navigation links and no automated axe violations for all 51 combinations. The earlier full browser suite and native results above remain baseline evidence. They were not repeated in full for this CSS fix.

## Open issues and handoff

1. **Live communications remain blocked.** Before enabling real traffic, validate participant authorisation, verified property representation, revocation, moderation, message privacy, atomic slot reservations and notification preferences across separate renter and professional accounts. No live services were exercised. Existing mobile viewing notes are separate from the web conversation preview.
2. **Outstanding device checks.** Chromium emulation and axe do not cover Safari, Firefox, real keyboards or screen reader usability on physical devices. Verify native iOS and Android separately. No production readiness, security or performance certification follows from these checks.

To roll back the contrast correction, revert `77a5a13` and repeat the signed-in checks. This would reopen the contrast finding. To roll back the navigation change, revert `249cd08` and rerun navigation and viewing tests. No data restoration is needed. Keep the example flag separate from live messaging.

## Compare to viewing · Renter walkthrough

[Compare Oak House and The Mill](http://localhost:3000/compare?homes=oak,mill&sample=1) reuses the contact preview for eligible example cards. Message Oak House, request January at Oak House and February at The Mill, then follow My viewings from The Mill. The existing reminder fragment selects the requested home and opens its month without filtering out other bookings. These simulated actions clear on refresh. No external contact or booking occurs.

Web typecheck, 1,031 Vitest cases and 15 selected Chromium regressions passed locally. The two-home case ran at 320, 768 and 1280 pixels. A scoped axe scan and launcher clearance check covered 320, 390, 768, 1024 and 1280 pixels. [Phone](compare-preview-320.png) · [Desktop](compare-preview-1280.png). Physical devices and live accounts remain untested. No schema change. Revert this UI commit to restore generic calendar entry.
