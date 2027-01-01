# Phase 09C - Housing Intent and Matching Engine

## Implemented

- Housing Intent Management has a production service adapter behind `NEXT_PUBLIC_INTENT_REAL=fixture`.
- Housing intents use existing server-side save, transition, versioning and household ownership RPCs.
- Pulse discovery has a live RPC adapter behind `NEXT_PUBLIC_PULSE_REAL_DISCOVERY=fixture`.
- The live RPC groups active statuses by canonical listing/property identity.
- Matching applies strict location, budget and bedroom requirements.
- Unknown or unconfirmed attributes are reported as unknown rather than matched.
- Results include human-readable matched, preferred, unmatched and unknown explanations.
- Seen state and private recommendation feedback use account-scoped tables and RPCs.
- Guest discovery is supported without exposing private intentions or account data.
- Ranking configuration is stored in a private, versioned matching schema.
- Cursor pagination and seen-first ordering are prepared at the database boundary.

## Migration

Migration `114_housing_intent_matching.sql` adds:

- `cribwise_pulse_seen`
- `cribwise_pulse_feedback`
- `kw_matching.ranking_versions`
- `list_cribwise_housing_intents`
- `mark_cribwise_pulse_seen`
- `save_cribwise_pulse_feedback`
- `cribwise_pulse_discovery`

The migration is additive and was replayed locally. It is not applied to production or staging.

## Feature flags

- `NEXT_PUBLIC_INTENT_REAL=fixture`
- `NEXT_PUBLIC_PULSE_REAL_DISCOVERY=fixture`

Existing fixture adapters remain the default when these flags are not enabled.

## Staging activation status

No staging environment is configured. Staging activation remains blocked until a separate
Supabase project, canonical staging origin and protected deployment configuration exist.
Both live flags remain unset on `main`; the existing fixture adapters remain the active
implementation until activation is explicitly authorised.

## Deferred infrastructure

- Geospatial radius matching is not enabled because existing listing coordinate coverage is incomplete.
- Semantic embeddings and model inference are deferred.
- Demand clustering is deferred.
- Live status media delivery remains subject to Phase 09B deployment.
- Publisher diversity and recommendation feedback currently use deterministic database ordering and isolated records.
- Saved-feed filtering can accept explicit canonical IDs while a production saved-state join remains available.

## Verification

- Migration replay: 10/10 passed.
- Database RLS suite: 151 passed, 3 skipped.
- Web typecheck: passed.
- Focused Housing Intent and Pulse unit suite: passed.

No production migration was applied.
