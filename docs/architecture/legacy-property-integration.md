# KW-309 · Existing listings and comparisons

## Read boundary

`adaptLegacy({kind, record, ...}, authority)` in apps/web/lib/legacy-property.ts returns one projection per listing or option. It never saves, recrawls or publishes inputs. Existing code keeps its current storage, routes, IDs, ranking and group sharing behaviour. The adapter is opt-in. No schema change or canonical feature activation is required.

An authorised caller must supply one trusted scope UUID and visibility independently of the source. Use private with ownerId, group_shared with groupId, public for an authorised published feed or guest for one isolated session. No guest identity survives the session. Validate account ownership and current group membership upstream, especially for UI projections that omit owner or group IDs. The file preview simulates a scope and grants no rights.

| Kind | Record and identity | Mapping |
| --- | --- | --- |
| published | Published cribwise_listings row or authorised loadListings feed item | Keeps listing UUID, weekly GBP rent, contract weeks, deposit and source URL. Numeric zero bills means included under the existing catalogue convention. Demo and staging IDs are excluded. |
| import | Extraction fields and a separate caller-supplied id | Explicit monthly and whole-property price candidates keep their original period and basis. A changed weekly field wins. No monthly conversion or listing refetch. |
| manual | One OptionInput or LocalOption and a separate id | Empty monetary inputs stay unknown, zero stays zero. Pass current edited values. For an unfinished guest draft supply a stable session-local key for each option. |
| comparison | Existing local comparison | Uses normalizeLocalComparisons for compatibility checks. Preserves original ID and ordered option labels including AA and later. Uses current fields rather than extraction candidates. |
| library | One cribwise_library row | Comparison item_id must equal payload.id. House and tray entries remain private pointers to listing IDs without invented offers. |
| group | One historical comparison containing option_a and option_b | Reads copied displayName, rent and other fields in their group. No join back to the creator's current private comparison. |
| backup | Parsed cribwise-comparisons-v1 envelope | Supports personal backups predating explicit origins. Original IDs remain in the preview. The existing restore operation assigns fresh IDs and times to new copies. Project those restored copies again under their new keys. |

The original option snapshot is retained in memory, including user edits and notes. Treat projections as sensitive. Preserve the source envelope separately for comparison title, destination, decisions and timestamps. No field is written into the original object. The optional refresh key remains `kribwise:new-comparison:v1`. Existing public example comparisons remain demo-only.

## Optional identity

Each result carries a KW-301 address and provider identifier. An area is at most a locality. A display label, room type or price cannot establish a dwelling or room identity. Until review the target is null. The offer uses the shared RentalOffer schema without the unresolved target and offer ID. No building or unit UUID is fabricated.

For an existing reviewed mapping supply a separate KW-305 IdentityRecord containing the projection's provider identifier, for example namespace `cribwise:comparison` and value `["legacy-id","A"]` encoded as a JSON string. An unlabelled listing uses a null second element. Use `linkLegacy(projection, identity, offerId)` to produce a new projection and a validated targeted rental offer. Omit offerId to resolve only the target. The caller must confirm the current snapshot still corresponds to that reviewed identifier, particularly after reordering or replacing options. Revoke stale side mappings. Never take an identity from a restored payload. Guest, demo and mismatched scope links are rejected. No implicit public-to-private linkage is made.

## Offline dry run

From the workspace root, run the synthetic example with Node 22 and installed dependencies.

```sh
npm run backfill:preview -- infra/tests/fixtures/legacy-preview.json
```

Supply one local JSON file of up to 8 MB with authority, records (1–10,000 tagged inputs), and optionally identities (up to 10,000 authorised records). Wrap a v1 backup as a single backup record. Run each owner or group separately. No credentials, Supabase access, external lookups or apply mode are used. Do not commit real exports or reports.

The CLI outputs JSON. Exit 0 means every input could be projected. Exit 2 means some inputs were skipped. Exit 1 indicates an invalid batch or execution failure. Eligibility counts input envelopes eligible for review only. Other counts cover individual projections. Missing address means no street, building number, name or identifier. Unresolved units include building-only references. Privacy restrictions count non-public projections. Skipped and blockedByScope list zero-based input positions.

Each proposed mapping identifies its input and flattened slot, optional side, action, visibility restriction and any unique existing target UUID. Multiple targets require review. Duplicate hints use indexed exact source references, canonical targets, building and unit identifiers, exact URLs or normalised names with locality. duplicateOf points to the first matching projection index. Similar names and reused URLs can give false positives. No hint merges records. The report omits raw options, names, addresses, URLs and principal IDs. Protect target IDs and the report as private operational data.

The synthetic example yields two eligible inputs, one potential duplicate, two missing addresses, two unresolved units and two guest restrictions. These counts describe only the fixture. Any production backfill requires separate approval.

## Regression coverage

Run npm run typecheck, npm run test:unit, npm run test:integration and npm run test:e2e. Unit tests use controlled HTML, legacy backups, bookmarks, pricing and identity fixtures. The component test exercises library saves, export reads, restores and the same group snapshot serializer used by sharing with a mocked database. Browser checks include guest creation, editing, blocked imports and group navigation. These checks do not exercise a live account or production write.
