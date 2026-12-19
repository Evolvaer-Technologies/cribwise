# KW-307 · Property deduplication

Migration `006_property_deduplication.sql` adds an administrator-only PostgreSQL service in the private schema. KW-305 continues to suggest matches. KW-306 confirmations carry no approval authority. No import, score, feature flag or client action creates an alias automatically.

## Review workflow

Use a named, authorised administrative database session at READ COMMITTED. The function runs with invoker privileges and an empty search path. The migration grants no application role review access. Private event storage has RLS enabled without client policies. There is no public RPC or admin UI. A shared database login records only that login, so require named sessions for individual accountability.

1. Choose two active IDs from the same authorised scope and entity level. Set the proposed duplicate as alias and the survivor as canonical. Pin a KW-304 evidence ID and revision belonging to either property. Keep the KW-305 algorithm version and rationale in the review reason where relevant. Avoid personal data in notes.
2. Submit queue with a fresh UUID. Repeated pending imports in either direction return the original queue ID and preserve the original orientation. Read private.cribwise_duplicate_queue. Leave uncertain pairs pending until reviewed.
3. Inspect both original identities, parents, current address and identifier records, source evidence, contradictions and historical observations. Confirm the evidence actually supports the proposed relationship. The database checks linkage and currency but cannot establish factual truth. Use reject for a false match. To change direction, reject and requeue.
4. Submit merge or reject with a new request UUID and the pending request ID as predecessor. Approval can pin newer supporting evidence. A failed approval leaves the pair pending. Read private.cribwise_merge_history for reviewer, reason, evidence revision, decision, time and predecessor.
5. To correct an error, submit reverse against the active merge request with its original evidence reference and a reason. Reversal remains possible if that evidence has since been superseded. Review any further proposed merge through a new queue entry.

The parameterised SQL call below returns the effective request ID. Persist request UUIDs in the calling administrative workflow before retries.

```sql
select private.cribwise_review_duplicate(
  p_request => $1, p_operation => $2, p_alias => $3, p_canonical => $4,
  p_evidence => $5, p_revision => $6, p_reason => $7, p_previous => $8
);
```

Pass NULL for the predecessor on queue. Use the exact same reviewer, key and payload to retry a committed operation. Replay returns the prior ID even after reversal. A changed payload with a committed key fails. A coalesced duplicate queue submission creates no new event. Retain the returned original key.

## Canonical identity and privacy

An active alias is a merge event without a reversal. Resolve it at read time inside an authorised scope. This example is for trusted database work only. The scope parameter must come from an independent access check.

```sql
select p.id as original_id, coalesce(a.canonical_id,p.id) as canonical_id
from public.cribwise_properties p
left join private.cribwise_property_aliases a
  on a.scope_id=p.scope_id and a.alias_id=p.id
where p.scope_id=$1 and p.id=$2;
```

Keep new observations attached to their actual source property. For combined history resolve each source ID using the same mapping and retain the original ID, timestamps and evidence revision. No physical reparenting, identifier reassignment, copying to the catalogue or public visibility change occurs. Existing application reads remain unchanged.

Each ID may participate in one active pair. This prevents chains, cycles and ambiguous reversals. Larger clusters require further review. Exact scope equality is required even across two private scopes. Parent IDs must agree exactly. Known physical types must agree. Active conflicting building numbers, building identifiers, postcodes, registry values within a namespace or unit labels block approval. Dwellings and rooms require matching active unit labels from both addresses or a shared unit namespace. Conservative comparisons may defer legitimate matches. Re-review subsequent source changes manually.

## Transactions and retention

A scope row lock serializes transitions. Property and identity rows are locked during validation. Unique predecessor and request constraints prevent competing outcomes. Each successful call appends a KW-304 decision and a private event in one transaction. Reversals use a rejected decision with an explicit reverse event. A rollback restores the previous queue, alias and intelligence state. The service never deletes evidence or edits prior decisions. Account and scope erasure still follow KW-304 cascades, including dependent review history. This is an operational audit trail within the retained scope, not a tamper-proof external ledger.

Merge and reversal invalidate all current derived intelligence in that scope, including dependent and descendant results. This deliberately trades recomputation cost for safe coverage. Consumers must ignore invalidated rows. Future derivation writers should take the same scope lock before reading inputs and publishing results or revalidate the alias snapshot before commit. No automatic regeneration runs here.

## Validation

Run `npm run test:migrations` and `npm run test:db` against the disposable embedded PostgreSQL harness. Tests cover initialization, upgrades, duplicate submissions, two-session retries and competing keys, access denial, scope and level boundaries, conflicting and missing shared unit identities, parent disagreement, evidence currency, transaction rollback, rejection, reversal, preserved source history, invalidation and account cleanup. No application deployment or production migration is required for validation.
