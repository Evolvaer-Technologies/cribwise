# Phase 09D - Property Consistency and User Actions

## Implemented

- Added durable canonical property event persistence for price, availability, listing and confirmed Pulse changes.
- Added property consistency and property history RPCs.
- Connected property details to current rent, published availability, active status count and latest durable event.
- Replaced direct signed-in saved-house, comparison-tray and comparison writes with idempotent library RPCs.
- Added private, account-scoped property watch RPC adapters behind `NEXT_PUBLIC_PROPERTY_WATCHING_REAL=fixture`.
- Added live property Pulse status loading behind `NEXT_PUBLIC_PULSE_PROPERTY_REAL=fixture`.
- Added authorised canonical property shares for household groups.
- Preserved listing and property references independently of temporary status existence.

## Migration

Migration `115_property_consistency_actions.sql` adds:

- `cribwise_property_events`
- `cribwise_group_property_shares`
- `save_cribwise_property_event`
- `save_cribwise_library_item`
- `remove_cribwise_library_item`
- `share_cribwise_group_property`
- `cribwise_property_consistency`
- `cribwise_property_events`

Listing and confirmed Pulse status triggers append durable property events.

## Feature flags

- `NEXT_PUBLIC_PROPERTY_WATCHING_REAL=fixture`
- `NEXT_PUBLIC_PULSE_PROPERTY_REAL=fixture`

Existing fixture adapters remain active when these flags are not enabled.

## Deferred activation

No staging environment is configured. Migration 115 is not applied and live adapters remain behind explicit flags.

## Verification

- Migration replay: 10/10 passed.
- Database RLS suite: 151 passed, 3 skipped.
- Web typecheck: passed.
- Pulse component tests: 27 passed.
- Property watching, Pulse and saved-state tests: 8 passed.

No production migration or live property publishing change was applied.
