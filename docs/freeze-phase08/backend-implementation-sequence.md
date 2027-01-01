# Backend implementation sequence

1. Close disposable Supabase evidence and RLS validation.
2. Add canonical property/listing/status identity persistence.
3. Persist Housing Intentions with account, group and lifecycle controls.
4. Persist Pulse media, publication and lifecycle with authority checks.
5. Add public Pulse projections and deterministic matching.
6. Persist watching and seen-state.
7. Add property history and evidence refresh jobs.
8. Persist notification subscriptions and delivery dedupe.
9. Add privacy-safe professional analytics aggregates.
10. Add live mobile synchronization and viewing persistence.
11. Re-run full frontend, RLS, browser and release gates.
12. Authorise staging and production rollout separately.

No migration or deployment action is included in Phase 08.
