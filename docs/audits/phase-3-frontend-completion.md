# Phase 3 frontend completion

Design is frozen for integration. Production approval remains open.

| Step | Delivered | Reference |
| --- | --- | --- |
| FE-3.1 | Four-step onboarding, monthly budget preview and reversible review edits | 2788bdc |
| FE-3.2 | Active housing profile, recommendation shortcuts and sample privacy controls | 0b48c95 |
| FE-3.3 | Inbox preferences, draft protection and quiet hours validation | 00aeec5 |
| FE-3.4 | Price comparison, catalogue recovery and purchase status | apps/web/app/pricing |

## Pricing boundaries

The public comparison appears with multiple visible eligible prices. Each row links to that offer's terms. The existing GB catalogue contract supplies prices, descriptions and billing periods. Business relocation remains separate. Free search and reviewed explanations remain visible without the catalogue.

Changing account or organisation resets the checkout form and request keys. The return page checks the requested ID against the authenticated purchase response and displays its status. It grants no access. No live payments, provider settings, database changes or deployments were made.

## Local verification

- Type checking and 820 Vitest tests in 111 files passed. A retry test initially failed because missing prices displayed the invalid-data warning. The corrected empty state passed on rerun.
- Eight targeted Chromium tests passed for guest onboarding, profile editing, privacy and catalogue fallback.
- The isolated Living smoke test passed using intercepted Supabase calls, including notification settings, price comparisons at 320 and 1280 pixels, keyboard focus, terms gating and a simulated pending-to-refunded status change. No checkout was submitted.
- Automated axe checks reported no violations in the tested onboarding, privacy dialog, delivery settings and populated pricing regions. Physical devices, screen readers and other browser engines remain unverified.

## Open integration gates

Validate authenticated profile persistence, group permissions, notification delivery and account switching in authorised staging. Verify approved catalogue terms, checkout, provider confirmation, entitlement changes and refunds with payment sandbox credentials before commercial release. No subscription management backend was added.

Next proposed work is Phase 4, beginning with the public rent calculator.
