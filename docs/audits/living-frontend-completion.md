# FE-2.6 · Living frontend completion

Phase 2 design is frozen for integration. The existing Living feature flag remains in place. Production approval is pending.

| Step | Frontend delivered | Evidence |
| --- | --- | --- |
| FE-2.1 | Role-aware shortcuts, keyboard focus and retry | 7d79f11 |
| FE-2.2 | Private setup and saved tenancy timeline | 24e2662 |
| FE-2.3 | Monthly category chart and optional expense splitting | eef2b40 |
| FE-2.4 | Per-occurrence balances, contribution history and corrections | 6596f84 |
| FE-2.5 | Vault retention, notification guidance, journal and checklist progress | 4b79e7c |
| FE-2.6 | Forecast comparison and final checks | apps/web/app/my-home/post-move.tsx and living.css |

## Reading the comparison

My expenses shows agreed personal shares. True Cost compares whole-household forecasts with fixed totals from the existing owner history service. The owner confirms a completed month before saving. Recorded costs reflect entries due in that month and do not establish that payments took place. Editing an expense later does not rewrite a saved comparison.

Each chart uses the larger of the two amounts as its own scale. Compare months using the labelled amounts. Differences use integer pence and retain the original forecast version. Optional bounds describe scenarios. Missing or invalid recorded totals make history unavailable. Zero is a valid recorded amount.

## Local verification

- npm run typecheck passed. npm test passed 815 tests across 111 files, including comparisons above, below and equal to forecast, inclusive bounds and missing data.
- npm run test:living-smoke passed with an isolated Next build, synthetic owner and intercepted Supabase calls. Chromium exercised keyboard navigation, exact amounts, recurring expenses, correction limits, checklist updates, saved comparisons, the empty vault and notification navigation.
- The open dashboard fit 320, 390, 768 and 1280 pixel viewports. Automated axe scans reported no violations at 320 pixels in dark mode and 1280 pixels in light mode. These scans cover the tested UI states only.
- git diff --check passed. No migrations, deployment, account changes or new dependencies.

## Integration gates

Verify owner and member isolation after revocation, concurrent edits, archive access, exact saved comparisons and Living Plus entitlements in authorised staging. Check document expiry and deletion, reminder timing and notification preferences with real services. Complete physical-device, Safari and assistive technology checks before release. Keep pilot and research participation optional.

Next proposed scope is FE-3.1 onboarding after approval.
