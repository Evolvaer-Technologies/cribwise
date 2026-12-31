# Next frontend review · Housing intention management

After [SO-6](signup-onboarding.md#so-6--professional-frontend-completion-report), inspect the existing housing profile manager, app/housing-profiles.tsx, lib/housing-preferences.ts, packages/contracts/housing-search.ts and migrations 033–034. Reuse active profiles and consent settings. Document any unsupported fields before proposing a typed adapter. Preserve existing writes. Keep fixtures inside isolated tests or an explicitly labelled preview.

Acceptance requires private account-scoped editing and cancellation, unknown budgets distinct from zero, working recommendation opt-out and keyboard-accessible mobile and desktop layouts. Test profile switches, failed saves, expiry, denied access, disabled features and unchanged Discover and Compare behaviour. No Pulse distribution, database changes or live integrations in this frontend step.

The existing security work below remains a separate release gate for the backend phase.

# S1-02 · Close the disposable Supabase evidence gap

**Proposed next task only. Await approval.** R0, technical founder with independent security reviewer. Continue the [existing validation](../audits/S1-02.md) for PRD-01–06 and 55–58. Allow 4–8 hours inside the foundation estimate if evidence is available.

## Objective and prerequisites

Decide whether the existing schema and access boundaries can support further work. Use the [S1-01 inventory](../audits/reconciliation.md), current HEAD and clean source diff, .github/workflows/database.yml and the exact revision's disposable Supabase job artefacts. Confirm the authoritative architecture revision. The local branch was ahead of its tracking reference, so an older green run cannot close this gate.

## Boundaries

Review existing redacted evidence first. Record SHA, workflow and runner versions, test names, role matrix, failures, skips, recovery evidence and disposition in the S1-02 report. If evidence is unavailable, record the missing items and keep the gate blocked. Any new isolated migration run requires separate approval and confirmed disposable targets. No production access, dependency installation, migration execution, application edits, new schema, pushes or deployment in this review. Never expose credentials or private fixtures.

## Required checks and acceptance

1. Match the exact tested tree to 001–102, generated contracts and reviewed role grants. Inspect migration ordering, defaults, function execution, storage access and compatibility with the previous client. Obtain isolated replay, queue recovery and restore logs.
2. Require evidence for anonymous, anonymous-session, two unrelated owners, member, removed member, restricted operator and worker. Check direct reads, RPC, stale sessions, shared links, profile switching, deletion and storage. Confirm denied access and legitimate owner continuity.
3. Check the disposable Supabase workflow separately from embedded test:db. Require current migration, RLS, recovery and restore passes without unexplained skips. Reuse typecheck, test, test:bundle and browser results only for the same source. Recheck import redirects, AI limits, feature gates and demo isolation if the revision changes.
4. Deliver a reviewed pass/block decision for each boundary with redacted logs or artefact references. Escalate any cross-account leak, schema drift or unknown role grant. Keep canonical changes and release blocked where evidence is absent. Rollback for this evidence-only task is documentation reversal.

Stop after the decision. Passing the checks authorises no deployment or follow-on implementation.
