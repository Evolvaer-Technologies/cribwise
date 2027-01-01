# Phase 07 · Professional Analytics and Demand Intelligence

## Scope

Phase 07 adds a frontend-only professional analytics workspace behind `NEXT_PUBLIC_PROFESSIONAL_ANALYTICS=fixture`.

## Implemented frontend behaviour

- Role-gated professional route at `/professional-analytics`.
- Simulated portfolio metrics with total and unique values.
- Property, status category and date-range filters.
- Property-level and status-level performance cards.
- Photo/video completion placeholders and duration fields.
- Conversion-path metrics and recent status summaries.
- Anonymised geographic, property, bedroom, rent, availability and requirement demand.
- Minimum cohort suppression below ten observations.
- Insufficient and suppressed states.
- Data range, sample size, freshness and methodology labels.
- Local export-preview confirmation without billing or file delivery.

## Shared contracts

The professional analytics contract provides typed events, metrics, trends, properties, statuses, demand buckets and reports. Event IDs and dedupe keys are stable, versioned and synthetic.

## Privacy and attribution

Metrics are illustrative and must not be presented as live platform or whole-market demand. The UI does not display renter identities, exact budgets, workplaces, protected traits or viewing histories. It distinguishes correlation from causal attribution.

## Feature gate

Development mode enables the workspace automatically. Ordinary builds require `NEXT_PUBLIC_PROFESSIONAL_ANALYTICS=fixture`.

## Deferred backend work

- Analytics event ingestion and dedupe.
- Unique-user aggregation.
- Property and status attribution.
- Media completion and duration collection.
- Server-authorised professional query scopes.
- K-anonymous aggregate demand pipelines.
- Historical report persistence.
- Export storage and delivery.
- Agency reporting.
- Billing and commercial entitlement integration.
