# Retroactive Phase 04 · Pulse Discovery

## Scope

Phase 04 is a frontend-only retrofit on top of Phase 02 housing intentions and Phase 03 Pulse Studio contracts.

## Implemented frontend behaviour

- Homepage property-update carousel.
- Dedicated `/pulse` feed.
- For You, saved, price, availability and viewing filters.
- Housing intention selection and combined public discovery.
- Property grouping with multiple statuses.
- Deterministic strict requirement filtering before ranking.
- Matching explanations with matched, preferred, unknown and unmatched requirements.
- Seen/unseen state and last viewer position in session storage.
- Account-scoped feed scroll, filter, intention, property and status restoration.
- Expiration, withdrawal, restriction, revocation, unavailable-property and deleted-record fixtures.
- Previous/next status and property controls with keyboard and touch navigation.
- Typed cursor contracts and deterministic preferred/freshness ranking.
- Isolated household-sharing preview and React Native preview entry.
- Shared account-scoped status viewed-state across Pulse Discovery and Property Passport.
- Full-screen property Pulse dialog with keyboard and visible controls.
- Direct Save, Compare, share, property details, hide, feedback and report actions.
- Expiry, withdrawal and unavailable-media handling through public status state.

## Reused systems

- Housing intent contracts and session preview adapter.
- Pulse Studio public status projection and media contract.
- Existing catalogue and Property Passport routes.
- Existing demo and account library state.
- Existing comparison and group entry points.
- Existing Poppins, Inter and semantic design tokens.

## Feature flag

- `NEXT_PUBLIC_PULSE_DISCOVERY=fixture`
- Development mode enables it automatically.
- Ordinary deployments omit it unless the flag is set.

## Mock limitations

The discovery adapter creates synthetic properties and statuses. It does not contact a live publisher, media service or recommendation backend. Video playback is represented as unavailable media in this retrofit. Group sharing remains a navigation handoff, not persistent group-status sharing.

## Deferred backend work

- Durable status and feed projections.
- Server-side deterministic matching.
- Production cursor pagination.
- Account-scoped seen-state and position persistence.
- Live status and property invalidation.
- Video processing and delivery.
- Production feedback, moderation and hide persistence.
- Publisher authority and RLS enforcement.

## Verification

Focused Vitest coverage passed for property grouping, strict matching, account isolation and feed invalidation.

Web typecheck passed.

Targeted Chromium coverage passed for the dedicated feed, viewer, Property Passport and mobile layout.
