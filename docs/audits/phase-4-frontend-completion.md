# Phase 4 frontend completion

The public tools and information pages are design-frozen for integration. Production approval remains open.

| Step | Delivered | Reference |
| --- | --- | --- |
| FE-4.1 | Local rent calculator, contract comparison and penny rounding | fe7cb1b |
| FE-4.2 | Reviewed guide snapshots, attribution and estimated monthly rent | 9eba744 |
| FE-4.3 | Policy navigation and comparison walkthrough controls | 80123d9 |
| FE-4.4 | Missing pages, route errors, loading and catalogue recovery | apps/web/app/route-state.tsx |

## Recovery behaviour

The shared missing page omits requested identifiers. Route errors offer manual recovery without rendering exception details. This boundary covers route content below the root layout. Homes uses a page-level Suspense fallback so missing Property Passports can keep HTTP 404 responses. Compare and Saved use route loading screens. Motion respects the reduced-motion setting.

Homes, Property Passport, selected comparisons and Saved offer manual catalogue refresh during outages. Empty search results keep a separate filter reset. The Saved collection prompt requires a ready library and a published feed. No fallback substitutes example listings for unavailable live data.

## Verification

- npm run typecheck passed. npm test passed 823 tests across 112 files, including loading announcements and manual error recovery.
- 14 targeted Chromium tests passed. They covered mobile Homes filters, Saved, disabled My Home, missing properties, manual retries, calculator, policy links and walkthrough. Catalogue 503 logs were expected in the unavailable fixture.
- The isolated area guide smoke test passed with synthetic data and verified unknown-route 404 behaviour. Automated axe checks passed for the tested public sections and missing-page state at 320 and 1280 pixels.
- No database, provider or production changes. The error boundary was tested as a component. Root layout failures, successful recovery against a live provider, physical devices and assistive technology remain unverified.

Next proposed task is Phase 5 cross-page visual and responsive QA.
