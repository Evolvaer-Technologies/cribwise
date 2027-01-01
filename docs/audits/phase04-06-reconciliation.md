# Phase 04–06 reconciliation audit

Revision audited: `c6df06c`  
Baseline: Phase 03 plus retroactive Phase 04, Phase 05 and Phase 06.

## Executive result

**Frontend reconciliation complete.** The Phase 04–06 frontend surfaces compile and pass focused verification. They preserve canonical property/listing separation and do not enable backend publication or production notification infrastructure.

Remaining work is backend-only and requires separate authorization.

## Implemented boundaries

| Area | Disposition | Evidence |
|---|---|---|
| Dedicated Pulse feed | Pass | `/pulse`, fixture adapter and status grouping |
| Homepage Pulse preview | Pass | Existing homepage carousel entry |
| Property Passport integration | Pass | [property-pulse.tsx](/Users/fabulousugo/cribwise/apps/web/app/houses/property-pulse.tsx) |
| Watching preview | Pass | [property-watching.tsx](/Users/fabulousugo/cribwise/apps/web/app/property-watching.tsx) |
| Shared property contracts | Pass | [pulse.ts](/Users/fabulousugo/cribwise/packages/contracts/pulse.ts) |
| Saved and comparison reuse | Pass | Demo and account saved state now share [property-saved-state.tsx](/Users/fabulousugo/cribwise/apps/web/app/property-saved-state.tsx); Pulse no longer writes a separate saved fixture key |
| Seen/unseen reuse | Pass | Discovery and Property Passport now use `kw.pulse.viewed.v1.<environment>.<account>` |
| Households | Partial | Existing snapshots and votes remain untouched; direct property/status sharing is not implemented |
| Notification delivery | Blocked by scope | Existing RPC notification centre remains live; property-watch preview is fixture-only |
| Backend changes | Pass | No migrations or production infrastructure added |

## Findings

| Priority | Area | Finding | Required reconciliation |
|---|---|---|---|
| High | Saved state | **Resolved:** Pulse, Property Passport and Saved use `usePropertySavedState`, preserving separate demo and published-library sources and deduplicating listing IDs. | Implemented; retain cross-entry unit and browser coverage. |
| High | Seen state | **Resolved:** Discovery and Property Passport now share [pulse-viewed-state.ts](/Users/fabulousugo/cribwise/apps/web/app/pulse-viewed-state.ts) and account-scoped status IDs. | Implemented; retain unit coverage for cross-surface and account isolation. |
| Medium | Viewer navigation | **Resolved:** The viewer supports previous/next status, previous/next property, keyboard arrows and touch swipe. | Implemented with visible controls and unit/browser coverage. |
| Medium | Position restoration | **Resolved:** Feed and property positions now use [pulse-position.ts](/Users/fabulousugo/cribwise/apps/web/app/pulse-position.ts), with account-scoped scroll, filter, intent, limit and status restoration. | Implemented; retain browser coverage for navigation and ineligible-position recovery. |
| Medium | Invalidation fixtures | **Resolved:** Explicit expired, withdrawn, restricted, revoked, unavailable-property and deleted-record scenarios are available. | Implemented; backend invalidation remains deferred. |
| Medium | Matching ranking | **Resolved:** Deterministic preferred-feature scoring, freshness ordering and property grouping are included. | Configurable live ranking remains backend deferred. |
| Medium | Group sharing | **Resolved:** The viewer includes an isolated household-share preview that preserves snapshots and votes. | Implemented; live authorised group RPC sharing remains deferred. |
| Medium | Cursor pagination | **Resolved:** Typed cursor request/page contracts and bounded mock pagination are implemented. | Live cursor retrieval remains backend deferred. |
| Medium | Mobile | **Resolved:** React Native navigation includes a contract-compatible Pulse preview tab. | Live native status, media and persistence remain deferred. |
| Low | Notification preview | **Resolved as scoped preview:** Mock watched-property updates remain isolated from existing live notification RPC alerts. | No delivery infrastructure added; backend notification integration remains deferred. |

## Regression audit

- Web typecheck passed.
- Mobile typecheck passed.
- 38 focused web Vitest tests passed across Pulse Discovery, Pulse Studio, Property Pulse, position, saved state, watching and Property Passport.
- 19 mobile Vitest tests passed.
- 6 targeted Chromium tests passed across `/pulse`, Property Passport, Saved and mobile passport layouts.
- No migration, production database schema, live publishing, media upload or notification delivery change was found.

## Deferred dependencies

- Shared public Pulse and viewing-state persistence.
- Account-scoped seen-state and feed-position storage.
- Canonical saved listing state across demo and published listings.
- Cursor pagination and property/status group retrieval.
- Server-authorised household sharing.
- Live status invalidation and authority checks.
- Video processing, playback and retention.
- Production feedback and moderation records.

## Recommended reconciliation sequence

The frontend reconciliation sequence is complete. Remaining work is backend-only and requires explicit authorization:
1. Persistent seen, watch and position state.
2. Live status publishing, authority and invalidation.
3. Server-side ranking and cursor pagination.
4. Authorised household status sharing.
5. Media processing/delivery and notification delivery.
