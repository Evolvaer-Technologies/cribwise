# Web frontend freeze · 2 January 2027

**Baseline** — main at `dfca5e0`. Preserve the renter and professional web journeys during integration. Keep accessibility, security and defect fixes open. No production release approval. This checkpoint covers Next.js, with mobile widths in Chromium. Native apps, real devices, Safari, screen reader sessions and participant studies remain unverified here.

## Walkthrough

Start the web dev server on port 3000. Open [frontend-flows.html](../planning/frontend-flows.html) from the checkout in a browser. The guide uses one existing local image and no remote assets. Its checkboxes record manual review in memory only. The role selector changes instructions, never account privileges. Use separate browser profiles for real account separation. Use only fictional details for preview steps.

| Journey | Expected result | Evidence and limit |
| --- | --- | --- |
| Sign up → account confirmation → onboarding | Renter preferences or professional welcome according to resolved account | `app/account/account-form.tsx`, `account/experience.tsx`, `onboarding/setup.tsx`. Synthetic sessions bypass real email and identity verification. |
| Renter → areas and budget → optional group → Homes | Review before saving. Intentions are optional and may be disabled. | `tests/intentions-smoke.mjs`, `tests/e2e/browser.spec.ts`. Intention preview uses session storage. |
| Browse → Pulse or property → shortlist → Compare → Budget | Check evidence, costs, Kriby and missing data. Groups and Community are separate optional paths. | [Client audit](client-frontend/README.md). Fixture catalogue outages exercise fallback. Live inventory, delivery and AI responses remain outside this gate. |
| Landlord → own listings or agent → represented listings | Distinct dashboard and verification context. No professional Groups shortcut. | [Professional audit](professional-frontend.md), `tests/professional-navigation.mjs`. Role, contributor review, representation, claim and publication permission need separate server checks. |
| Prepare → review → resume → reload | Same-tab draft resumes without photos, then expires on refresh. | `app/professional-listings/drafts.tsx`. Drafts do not create public listings or become eligible Studio records. |
| Portfolio → Studio → analytics | Inspect eligibility, status lifecycle and report scope independently. | `tests/pulse-smoke.mjs`. Example publication does not distribute a status to a second account. Example metrics cannot establish conversion. |
| Property → enquiry → appointment → reply | Use Preview as within one tab. Renters use the header or menu, professionals also have Inbox. | `app/viewings/preview.tsx`, `tests/e2e/browser.spec.ts`. Simulated calls and appointments. Direct links or reloads can lose in-memory context. |
| My Home → expenses → documents → preferences | Independent household path, no automatic move-in from a viewing. | `tests/living-smoke.mjs` intercepts account and storage calls. Live isolation and notification delivery remain open. |

## Local evidence

Commands below ran from `apps/web`. The browser suites share port 34821 and run sequentially.

- `npm run typecheck` passed. `npm test` passed 1,017 tests in 138 files.
- `npm run test:e2e` passed 189 Chromium tests. Three require an explicit finance fixture and were skipped in this run.
- `KW_FINANCE_SMOKE=1 npm run test:e2e -- -g 'estimated housing cards|private move-in breakdown|mobile affordability sliders'` passed those three. All 192 cases passed across the two configurations.
- `node tests/living-smoke.mjs` passed keyboard, exact pence, desktop, vault and notification checks with synthetic accounts.
- Prior listing checkpoint on the same application code ran `node tests/groups-smoke.mjs` with screenshot capture. Both professional roles passed the seven destination checks at 320 and 1280 pixels, including draft expiry. See the professional audit for evidence. No live provider or database test is implied.
- Anonymous localhost HTTP checks returned 200 on 22 route paths, including onboarding, account, discovery, contact, professional and household screens. Sign-in prompts and unavailable screens can return 200.
- A separate Chromium check exercised the guide from disk and over loopback in both themes at 320, 390 and 1280 pixels. All three roles had eight steps, working check/reset, local links, a loaded photo and no horizontal overflow.

## Handoff

First review the walkthrough with one tester per role. Record where they stop, what they expected and which preview boundary they reached. No participant results have been collected. Before enabling real writes, verify account separation, representation revocation and draft ownership in an isolated environment. Then validate a real two-account enquiry and viewing lifecycle with server-side participant checks, conflicts, cancellation and notifications. Keep publishing, storage and analytics gates independent. This documentation checkpoint changes no runtime settings, APIs or schema. Remove the guide and its documentation links to roll it back.
