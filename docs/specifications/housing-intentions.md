# Phase 02 · Housing intention management

Reviewed main at `87f5168`. Scope is a web preview for signed-in renters. Open `/intentions` with the local development server. Isolated Chromium builds use `NEXT_PUBLIC_INTENT_PREVIEW=fixture` in the synthetic test server. Omit this variable in deployments. Ordinary production builds suppress entry points and show an unavailable message at the route. Browsing, onboarding and existing account settings remain optional and independent.

## What a renter can do

Create multiple searches, save a draft at its current step, reload the tab, resume, review each section, confirm activation, edit, pause, resume, mark fulfilled, archive and duplicate into a fresh draft. Copies restart with alerts off. Archived records are retained in this preview. Unknown costs remain null and unset attributes have no value. Only rental scenarios are offered. No purchase catalogue or purchase affordability contract was found.

1. Choose a rental goal, urgency and move date. Kriby can propose location, bedrooms and approximate rent locally. Missing details prompt follow-up. The user can edit before explicitly applying suggestions. Raw descriptions are transient.
2. Enter a primary area and up to four alternatives, radius, destination, commute mode and time limits, including overnight travel. Existing profile import uses the first destination. This does not assert journey feasibility.
3. Enter GBP monthly amounts and up-front limits in pounds. Store pence, keep utilities and travel as estimates, and record bills and strict or flexible preferences. No new affordability calculation runs.
4. Select home attributes and assign required, preferred or flexible priority.
5. Set transport, proximity, neighbourhood, amenities and accessibility priorities.
6. Review and edit, set an optional review date and alert preference and confirm. Example opportunity counts illustrate the UI only. Alerts are never sent.

## Repository audit and implementation map

| Files | Decision |
| --- | --- |
| packages/contracts/housing-intent.ts and index.ts | Typed lifecycle, group reference, availability, budget, location, priorities, notifications, validation and service. Uses existing housing-search filters and moneyFromDecimal / convertPeriod. Contracts have no browser storage dependency. |
| apps/web/app/intentions/{page.tsx,editor.tsx,intentions.css} | Responsive dashboard, guided form, review, loading, empty, offline, failure and access states. Reuses Poppins, Inter, semantic tokens and the existing landing image. |
| apps/web/app/intentions/{model.ts,entry.tsx,filters.tsx} | Account-specific session adapter, group reads, conflict checks, renter-only entry and opt-in search handoff. No new Supabase writes. |
| Web app/onboarding/welcome.tsx, homepage.tsx, profile/profile-overview.tsx | Optional entry. Reuse active profile through app/housing-profiles.tsx and lib/housing-preferences.ts. Explicit import copies areas, first commute destination, monthly expenditure and upfront limits with a profile reference when recommendations are enabled. No profile mutation or automatic sharing. |
| Web app/houses/house-feed.tsx, compare/commute-planner.tsx | User-selected active individual intentions prefill location, minimum bedrooms and converted weekly rent. Search remains explicit. The user can remove suggested filters. Shared commute labels, local area shortcuts and area normalisation avoid a second transport vocabulary and external location queries. |
| Web app/saved/saved-list.tsx, compare/compare-board.tsx, groups/groups-client.tsx, kriby-guide.tsx | Contextual links to the planner. Saved property IDs, comparison trays, rankings and private group inputs remain untouched. Kriby uses the existing interpretHousingSearch fallback. No additional AI endpoint. |
| Web tests/browser-server.mjs, groups-smoke.mjs, intentions-smoke.mjs and components/housing-intent.test.ts | Isolated fixture build, real browser controls and injected storage failures. |
| docs/master/IMPLEMENTATION_STATUS.md, planning/NEXT_TASK.md and this specification | Progress, evidence and deferred work. |

The existing saved library stores homes and comparisons. Profile subscriptions in migration 042 and notification preferences in 043 are separate from a search draft. No additional live saved-search service is introduced. Existing notification centre and mobile push behaviour are unchanged. Mobile App.tsx retains its navigation. A native editor and physical-device checks remain future work.

## Privacy and boundaries

The tab uses sessionStorage keyed by environment and account. Explicit Save draft survives refresh, with no cross-device sync. Tab closure normally clears it. This is unencrypted browser storage. Use test accounts and synthetic details on a trusted device. Storage failure leaves prior data intact and the editor available. Cancel, ordinary links and tab unload warn about dirty edits. Browser history navigation and process termination cannot guarantee recovery of unsaved work.

The account session remounts on identity changes. Guests, professionals and unresolved roles cannot open renter content through the preview. Client restrictions cannot establish server authorisation. Group creation reads existing RLS-protected group membership and shared requirements only. Owners can propose a combined budget manually. The UI checks conflicting bounds and equality constraints and comparable required proposal fields, then rechecks ownership and shared requirements before saving. Confirmation is the owner's local acknowledgement. Member voting, live consensus, distribution and per-member financial data are excluded. Offline access cannot establish fresh membership.

## Backend phase

- Reuse 033–035 profiles, preferences and group requirements. Add an account-scoped, versioned intention extension only after approval. Validate scope, state transitions, idempotency, expected revision, access on every read/write, owner transfer, group departure and professional role change. Require RLS and negative cross-account tests. Include correction, export, deletion and expiry policy.
- Preserve supported rental periods, price basis, missing evidence and confidence. Resolve areas and commute evidence with approved providers. Apply explicit hard constraints first, handle unknowns separately, score preferences only after permission checks and measure query plans before proposing indexes.
- Use durable, deduplicated events on activation, pause, fulfilment, membership changes and listing withdrawal. Cancel stale jobs, enforce notification consent, quiet hours and frequency, bound retries and audit delivery. Keep private locations, budgets and raw prompts out of alerts, analytics and logs.
- Any future semantic assistance requires redaction, user consent, bounded cost, grounded inputs and explicit review. No upload storage is needed here. See [Pulse readiness](pulse-readiness.md) for separate media controls.
- Roll back by disabling fixture builds and reverting the frontend files. No database rollback is needed. Do not migrate preview records silently.

## Verification evidence

- `npm run typecheck` and `npm run typecheck -w @evolvaer/mobile` passed.
- `npm test` passed 873 web tests in 118 files. The initial quota test targeted the wrong storage prototype. Injecting a throwing writer exercised failure without changing browser globals. Node emitted experimental localStorage warnings.
- From apps/web, `node tests/groups-smoke.mjs` passed the isolated build and synthetic Chromium run. Exercised professional and renter navigation, account switching, group permissions in the UI, editable local Kriby proposals, draft reload, activation, editing, pause, resume, duplication, fulfilment, archiving, Discover filter handoff and group review. Checked overflow at 320, 390 and 1280px and scoped axe on the property step at 320 dark and 1280 light. Earlier Garden and Location locator failures were resolved with accessible role selectors. Unit tests covered account storage isolation, write failures, invalid amounts and group conflicts.
- From apps/web, `npm run test:e2e -- --grep 'housing profile|onboarding|goal questions|unknown budget|mobile Homes|Saved uses|Kriby|Compare shows|profile cards'` passed 24 targeted Chromium checks with the preview disabled. Isolated servers logged catalogue 503s without a live provider. No hosted service or native device verification.
- `git diff --check` passed. No dependencies, migrations, production writes or deployment. Full-platform regression and responsive consolidation remain later phases.

[Phase 03 proposal](../planning/NEXT_TASK.md) covers an isolated professional composer. Retain the reviewed account and authority boundaries.
