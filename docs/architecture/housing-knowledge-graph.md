# KW-1001–KW-1010 · Housing Knowledge Graph

The housing knowledge graph uses the existing PostgreSQL schema. It does not add a separate graph database.

## Relational representation

Canonical properties continue to live in `public.cribwise_properties`, addresses and identifiers in the existing canonical tables, evidence in `public.cribwise_evidence_*`, and community extraction in `kw_community.extraction_*`.

`kw_community.graph_nodes` stores typed graph entities and temporal/evidence metadata. `kw_community.graph_edges` stores typed relationships, validity, verification and evidence references. An inferred edge is never promoted to a verified fact.

## Projections

Property and area projections are read-optimised JSON snapshots. Official, advertised, community and calculated data remain separate. Historical evidence remains in source tables and is not deleted merely because a projection expires.

Public reads expose only public, authorised Property and Area projections. Raw graph nodes and integrity results are moderator-only. Private and restricted graph nodes require no public graph query path.

## Invalidation

The graph invalidation queue records changes, expiry, withdrawal, merge, supersession, conflict, visibility and deletion. Affected Property and Area projections receive an invalidation marker and are regenerated transactionally or by an authorised worker.

## Integrity

Synthetic and human-reviewed graph checks are separate evaluations. Tests cover referential integrity, temporal validity, merges, deletion propagation, access controls and projection consistency.
