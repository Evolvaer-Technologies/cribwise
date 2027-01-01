# Phase 09E - Notifications and Background Processing

## Implemented

- Reused the existing outbox, notification preference, email digest and mobile push infrastructure.
- Added Pulse, watched-property, household and viewing notification categories.
- Added property-event, group-share and lifecycle outbox triggers.
- Added lifecycle reconciliation for expired statuses and due email deliveries.
- Added private worker failure recording and staff-only background health reporting.
- Added a bounded background processing script for lifecycle and notification outbox work.
- Added retry, lease, settlement and stale-work observability at the database boundary.

## Migration

Migration `116_notifications_background_processing.sql` adds or extends:

- Notification category validation.
- Extended outbox aggregate types.
- Property-event and property-share outbox triggers.
- Worker failure recording.
- Lifecycle reconciliation.
- Staff-authorised background health reporting.

Existing notification preferences, quiet hours, email batching, push targeting and expired-link checks are reused.

## Worker

Run:

```sh
npm run process:background -- 4
```

Required environment:

- `KRIBWISE_BACKGROUND_DB_URL`
- A database role `kw_backend_worker`

The worker does not receive notification text or private housing requirements.

## Deferred infrastructure

- No hosted scheduler or production provider credentials were configured.
- Push delivery remains handled by the existing provider adapter and requires activation separately.
- Email provider credentials remain server-side and staging-specific.
- No staging migration or scheduled worker was activated.

## Verification

- Migration replay: 10/10 passed.
- Database RLS: 151 passed, 3 skipped.
- Web typecheck: passed.
- Infrastructure suite: 13/13 passed.
- Worker recovery suite: 5/5 passed.
- Background worker bounds test: passed.

No production migration or live notification delivery was activated.
