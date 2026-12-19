# KW-304 · Canonical property database

## Pre-implementation review

Reviewed migrations 001–004, the synthetic catalogue fixture, the web catalogue reader, the personal library and group snapshot code. No hosted records were read.

| Existing boundary | Relationship to the canonical model |
| --- | --- |
| 001 groups, members, comparisons and invites | Membership is managed by the existing owner trigger and invitation RPCs. Group comparisons retain independent option_a and option_b JSON snapshots with notes and links. The new group scope references a group and uses the existing membership policy helper. No address, property identity or consent is inferred from a comparison or invitation. |
| 002 published listings | The catalogue exposes published rows only. The application treats rent and bills as weekly figures and excludes the three synthetic staging IDs. A rental offer can optionally reference a listing. This link carries no automatic conversion, matching or publication. Multiple historical offers can reference the same listing. |
| 003 account library | The owner-only key is (user_id, kind, item_id). Payloads include private comparisons, decisions and imported details. House and tray bookmarks can contain legacy example keys. No backfill, foreign key or trigger reads these payloads. |
| 004 group access | The owner SELECT policy and narrowed function grants remain intact. No new security-definer code is required. |

Apply only the next versioned migration through the existing reviewed release procedure. The application continues to read its original tables. No database row is created from a private import by this change.

## Entity relationships

[Migration 005](../../infra/migrations/005_canonical_properties.sql) adds 13 tables in a single transaction. All names below use the public schema unless marked otherwise. The feature switch is independent of the ownership graph.

```mermaid
erDiagram
  AUTH_USERS o|--o{ cribwise_property_scopes : owns
  cribwise_groups o|--o{ cribwise_property_scopes : shares
  cribwise_property_scopes ||--o{ cribwise_properties : partitions
  cribwise_properties o|--o{ cribwise_properties : contains
  cribwise_properties ||--o{ cribwise_property_addresses : located_at
  cribwise_properties ||--o{ cribwise_property_identifiers : identified_by
  cribwise_properties ||--o{ cribwise_rental_offers : offered_as
  cribwise_listings o|--o{ cribwise_rental_offers : advertised_in
  cribwise_property_scopes ||--o{ cribwise_evidence_sources : isolates
  cribwise_evidence_sources ||--o{ cribwise_evidence_records : supplies
  cribwise_properties ||--o{ cribwise_evidence_records : concerns
  cribwise_evidence_records ||--o{ cribwise_evidence_links : from_revision
  cribwise_evidence_records ||--o{ cribwise_evidence_links : to_revision
  cribwise_evidence_records ||--o{ cribwise_property_observations : substantiates
  cribwise_properties ||--o{ cribwise_property_match_decisions : subject
  cribwise_properties ||--o{ cribwise_property_match_decisions : candidate
  cribwise_evidence_records ||--o{ cribwise_property_match_decisions : informs
  cribwise_properties ||--o{ cribwise_derived_intelligence : describes
  cribwise_derived_intelligence ||--|{ cribwise_insight_evidence : requires
  cribwise_evidence_records ||--o{ cribwise_insight_evidence : supports
```

### Identity and history

- [KW-301](property-domain-model.md) maps buildings, dwellings and rooms to rows in cribwise_properties. Unit IDs and building IDs share one UUID key space. A building has no parent. A dwelling requires a building. A room requires a building or dwelling. A composite foreign key checks the actual parent level and scope. Every edge strictly ascends this hierarchy, which rules out cycles without a recursive trigger.
- Unknown physical form and occupancy, no address and no external identifier are valid. A room must explicitly have physical type room. HMO status can remain null. Address precision requires the corresponding detail. Coordinates must be paired and within range. Do not turn missing identity fields into matching evidence.
- Namespaces must identify the issuing registry, including jurisdiction. Only active registry identifiers are exclusive within a scope and namespace. A property cannot repeat an identical active key. A provider ID, postcode, same building, room label or approximate coordinate can legitimately repeat across units. Retire identifiers rather than repurposing them. Partial indexes retain prior assignments.
- A match decision links two distinct entities of the same level in one scope and cites a specific evidence revision. Decisions are historical events. Even acceptance performs no merge. Cross-scope matching requires a separate privacy review.
- [KW-302](financial-domain-model.md) maps offer prices to safe integer minor units with explicit currency, basis and period. Known amounts require currency and period. Non-known amounts must be null. An unknown bill or cap is never converted to zero. Keep offer history by adding rows and ending old validity windows. Incomplete tenancy dates are allowed at import. Validate complete terms before any obligation calculation. This schema does not generate payment schedules.
- [KW-303](evidence-model.md) maps source, target, verification, matching, confidence and timestamps to relational columns. Only original and normalised claim values use JSONB. A revision after 1 references its predecessor for the same property and scope. Observations point to the corresponding evidence revision for their value. Evidence links connect supporting, correcting, superseding or conflicting revisions. New evidence never changes stored comparison snapshots.
- Write the insight and its evidence links together in one transaction. A deferred constraint requires the designated primary link at commit. The junction permits only one revision per evidence ID per insight. Additional same-scope evidence can describe a different entity, for example a building that contains the room. Reverse indexes support invalidation queries.
- This property store is a subset of the domain contracts. Standalone geographical claims, full conflict resolution workflows, recalculation and model execution are outside 005. Trusted future writers must use the runtime validators, check source freshness, prohibit demo ingestion, verify claim meaning and units, and append revisions. SQL enforces key relationships and basic value shape. It does not implement automatic inference, immutable storage against administrators, graph-wide dependency invalidation or automatic publication.

## Security and feature gate

The only initial row is the canonical_properties switch in cribwise_property_features with enabled false. Client roles cannot change it. The restrictive scope policy requires that switch before any canonical properties or rental offers can be read. No web route uses these tables. Enabling the switch is a separate release decision.

| Boundary | Read behaviour after deliberate enablement |
| --- | --- |
| Anonymous | Only public scope IDs and classifications, selected active property attributes and selected offer terms. Public offers require advertised provenance and a currently published, non-staging listing. |
| Authenticated owner | Public access plus their own private scopes using auth.uid(). |
| Current group member | Public and personal access plus group scopes authorized by private.cribwise_member_group_ids(). Removal revokes future group reads. |
| Restricted processing | A policy UUID is mandatory. No client policy admits restricted scopes. |
| Raw and sensitive data | Addresses, identifiers, sources, evidence, observations, decisions, insights and links have RLS with no client grants or policies. Scope principal columns and offer listing IDs are excluded from client grants. |

Only safe columns are granted. Unrestricted SELECT * is intentionally unsupported on the new tables. All client writes are denied. Default privileges are also revoked from service_role. RLS bypass alone does not provide SQL grants. No worker credentials, writer role or elevated helper is installed. A reviewed future processing role needs explicit, narrowly scoped privileges. Never put administrator credentials in an app client.

A scope represents one audience. A graph cannot span partitions even when two partitions have similar names or identical addresses. Visibility is inherited from the scope. Treat its ownership and visibility as permanent. Private imports belong in owner scopes. Keep public entities independently reviewed before creating a public scope. Removing publication hides the linked offer, while independent public property attributes retain their own lifecycle. Private data must never be copied into that public graph.

## Deletion and recovery

The migration does not delete existing records. Deleting an existing listing clears only the optional listing reference, hiding the associated public offer. Deleting an account or group cascades through its new scopes and their graphs. Deleting a parent property can remove all descendant units and dependent records. Prefer retirement and withdrawal over physical deletion. Evidence physical deletion may cascade through history or be blocked by required primary support. No new foreign key cascades deletion back into old tables.

For rollback keep the feature disabled or disable it again under release control. Existing application versions can continue on schema 005. Preserve new records and investigate failures before any repair. Follow the [recovery strategy](../deployment/rollback-strategy.md). Reverting application code does not undo SQL.

## Local verification and type generation

Run from the workspace root under Node 22 with the locked dependencies installed.

```sh
npm run generate:db-types
npm run test:migrations
npm run test:db
npm run typecheck
```

The [catalogue generator](../../infra/tests/database-types.mjs) runs only on the fresh embedded schema. It produces [Database and Json](../../packages/contracts/database.generated.ts) exported by @evolvaer/contracts. It covers public Kribwise rows, inserts, updates, public-to-public foreign keys and existing public RPCs. It excludes managed auth internals. These types describe schema shape, not role permissions. The existing browser client remains unchanged. Normal migration tests compare the generated result against the tracked file.

The migration harness starts empty and upgrades populated 001, 002, 003 and 004 fixtures. It checks legacy rows, RLS, no copied application data and the disabled switch. The [property tests](../../infra/tests/property-database.mjs) run in the existing disposable security suite under real PostgreSQL roles with synthetic identities. They exercise ownership, membership removal, restricted access, column grants, protected writes, hierarchy, uniqueness, price bounds, pinned history, incomplete support, offer expiry, unpublication, disabling the feature on open sessions and account cleanup. The database workflow separately repeats security tests against its disposable Supabase CLI instance. No linked project is required.
