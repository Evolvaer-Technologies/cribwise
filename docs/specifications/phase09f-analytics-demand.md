# Phase 09F - Analytics and Demand Intelligence

## Implemented

- Added versioned professional analytics event fields and strict ingestion validation.
- Corrected aggregation to distinguish event totals from unique account counts.
- Added attribution-window and conversion-path fields without individual renter payloads.
- Added Pulse category-aware daily aggregation.
- Added a professional demand RPC derived only from eligible active housing intentions.
- Added minimum-cohort suppression and hourly repeated-query restrictions.
- Added a live professional analytics report RPC for portfolios and listings.
- Added `NEXT_PUBLIC_PROFESSIONAL_ANALYTICS_REAL=fixture` for real reporting.
- Preserved fixture reporting until the live flag is explicitly enabled.

## Migration

Migration `117_real_analytics_demand.sql`:

- Extends analytics events with version, conversion path and attribution window.
- Adds private demand query-limit state.
- Fixes unique-account aggregation.
- Adds `cribwise_demand_intelligence`.
- Adds `cribwise_professional_analytics_report`.

## Privacy

Demand reports expose only coarse registered-area, bedroom and rent-band buckets.
Buckets below ten unique users are suppressed.
Private budgets, exact locations, workplace details, protected characteristics and viewing histories are not returned.

## Activation

No staging environment is configured. Migration 117 is not applied and live analytics remains unset.
The existing synthetic report remains isolated and clearly labeled.

## Verification

- Migration replay: 10/10 passed.
- Database RLS: 151 passed, 3 skipped.
- Web typecheck: passed.
- Professional analytics component tests: 3/3 passed.

No production migration or live analytics activation occurred.
