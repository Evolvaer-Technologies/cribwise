# Phase 05 · Dynamic Property Details and Property Intelligence

## Scope

Phase 05 extends the existing web Property Passport with a frontend-only Pulse preview. It reuses canonical property/listing references, existing save and compare actions, the Property Passport API, evidence contracts and property history sections.

## Implemented frontend behaviour

- Active synthetic Pulse updates appear from the Property Passport.
- Status cards show latest update, category, expiration and seen/unseen state.
- Opening a status uses a property-focused viewer that leaves permanent passport information visible.
- Unavailable media does not block property details.
- Seen state is account/session scoped.
- Selected status identity is retained in tab session storage for navigation restoration.
- Property provenance identifies advertiser source, verification, identity and freshness.
- Demo history explicitly distinguishes example observations from durable property history.
- Save, compare and existing passport journeys remain independent of status lifecycle.

## Canonical identity

Demo listings use existing `demo-*` listing IDs. Canonical records use `entry.propertyId`, while listing IDs remain separate. Pulse projections are attached to the existing listing key and prepared to carry a canonical property ID without merging or creating independent property records.

## Deferred backend work

- Public status persistence and RLS.
- Canonical property/status foreign keys.
- Server-authorised publisher identity and property-specific rights.
- Live status publication and status lifecycle workers.
- Persistent seen/unseen and watching state.
- Media quarantine, signed delivery and retention.
- Production property-history pipelines.
- Duplicate-property resolution and external listing reconciliation.
- Live enquiry/viewing persistence and provenance pipelines.

## Verification

Focused Vitest coverage passed for public status projection, account-scoped seen state and storage failures.

TypeScript type checking passed. Targeted Chromium coverage passed for property Pulse navigation, the mobile gallery and property Passport regressions.
