# KW-801 · Persistent Community

## Routes and rollout

Apply [migration 012](../../infra/migrations/012_community.sql) after migrations 001–011. Keep the existing Supabase project URL and publishable key. The application requires no additional secret or Storage bucket. Only expose the public schema through PostgREST. Deploy the application after the migration and reload the PostgREST schema cache if the new RPCs are unavailable.

- `/community` uses the live feed when both Supabase settings are present. Guests can read public discussions. An unavailable live database produces a retry state. The application never substitutes sample observations for a failed read.
- `/community?sample=1` explicitly selects the existing demo. An unconfigured installation also starts in demo mode. The homepage sends the sample discussion links there. Legacy numeric question anchors select the sample feed. The ask and discussions anchors remain on the existing route.
- The original feed used component state and browser object URLs. No Community storage key needs importing. The demo retains its fictional audience choices and in-memory interactions. Neither examples nor historical browser data are sent to the live repository. Neither feed creates property evidence or verified observations.

The existing account session remounts state when identity changes. The composer and timeline reset when switching between public and private rooms. The publishable Supabase client forwards the active session. The repository supplies an expected account on mutations to reject a stale composer after an account change. Only the server determines authorship.

## Data and access

The repository in `apps/web/lib/community.ts` validates read projections and calls two JSON RPCs. The private schema holds members, entries, photos, history, marks and moderation events. All six tables have RLS enabled, with no direct schema or table grants to clients. Member, entry and mark policies restrict reads to the owner. Other operations default to deny. Both public functions are security definers with empty search paths. They run with the owner's privileges and therefore explicitly enforce access independently of RLS. No RPC accepts a client-selected author, timestamp, moderator role or raw state.

| Reader | Scope |
|---|---|
| Guest | Published public posts, visible replies, public photos and counts |
| Signed-in account | Guest access, own drafts and eligible revision history, own likes and bookmarks |
| Current group member | The same operations scoped to one selected private group |
| Appointed moderator | Public published and hidden contributions with explicit moderation operations |

Public reads always require a null group ID, including searches, saved items, threads and media. Private reads and mutations require a current membership for the requested group. A reply inherits its root’s group and category, and its parent must be a top-level comment on that root. A hidden, removed or deleted ancestor suppresses the published branch. Access is checked on the next read or write. A previously viewed page or downloaded image cannot be recalled.

Public projections omit account IDs and bookmark owners. A non-anonymous author gets a server-generated unique renter alias. Anonymous posts retain an internal account relationship. Supabase anonymous sessions cannot contribute. Claims in profile metadata grant no moderation privileges.

## Lifecycle

- New posts, comments and comment replies start as drafts or published entries. Save a draft explicitly and reopen it under **My posts** in the same room. Authors can edit eligible text, publish their drafts and delete their drafts or published entries. Scope, author, attachments, parent and category are fixed at creation.
- Every content or moderation change locks its target and requires the displayed revision. A stale change fails. Previous text, status and timestamps are archived for eligible authors. Deleted entries become empty tombstones with their own photos, revision text and marks purged. Descendant contributions are suppressed. Deleting a group or account can cascade through its associated threads.
- Likes and bookmarks use explicit on/off operations and one primary key per contribution, action and account. Repeated likes do not inflate counts. A failed create response may follow a committed write. Reload before retrying a submission.
- The browser resizes up to four photos to JPEG, with an 800-pixel maximum edge. Each stored string has a 180,000-character limit. Media is fetched on demand through the same visibility checks. The database checks envelope and length only. It does not scan uploads or guarantee that a custom client stripped metadata. Monitor storage and traffic before increasing limits.
- Default pages contain 20 entries, capped at 40. Cursor ordering uses the original timestamp and UUID, with the like count first for Popular. New posts do not shift the cursor. Popular ordering can change between requests. The client deduplicates IDs. Threads are newest first, with parent references for replies. Earlier versions use decreasing revision numbers. Updates are fetched after mutations and on page reload. There is no realtime subscription.

## Moderation

Only a trusted database operator can appoint or revoke a moderator. Verify the account ID separately. Example commands for psql follow, using a bound account UUID.

```sql
insert into kw_community.members(account, moderator)
values (:'account_id'::uuid, true)
on conflict (account) do update set moderator = true;

update kw_community.members set moderator = false
where account = :'account_id'::uuid;
```

An appointed moderator may hide or remove a published public contribution, restore a hidden one or remove it permanently from the feed. The Moderation tab lists hidden public entries. Removal is terminal. The audit records the acting account, revision, action and time. The moderator role cannot edit another author's text, publish drafts or override group membership. It confers no group moderation power.

## Verification

Run `npm run test:migrations`, `npm run test:db`, `npm test`, `npm run typecheck`, `npm run build`, `npm run test:bundle` and `npm run test:e2e`. Database tests exercise the actual SQL with distinct roles and accounts. Component and transport tests simulate Supabase. The isolated browser suite uses the unconfigured demo. Before rollout, verify the RPCs against a configured staging project with two accounts, a signed-out browser and a separately appointed moderator. Check membership removal, publishing after reload and photo visibility after hiding a post.

## KW-802 · Geographical and topic communities

Apply [013_community_spaces.sql](../../infra/migrations/013_community_spaces.sql) after KW-801. It extends the existing entry and feed RPCs. Older public posts remain in the main feed and can appear by housing category. They acquire no inferred location. Private rooms never participate in community filtering.

- `/community/discover` searches the directory on the device. The property-core normaliser and canonical address schema handle name matching. The UK postcode parser reduces a full postcode to the outward district before matching. Searches do not use a device location, geocoding provider, profile, saved home or property address table.
- `/community/[slug]` shows the community, its ancestry, related areas, an exact or inclusive feed and membership controls. Follow adds a feed source. Join separately permits starting a discussion there. Guests can read public content. Authenticated visitors can reply to visible discussions without joining. Topic pages also collect public posts in the corresponding category.
- `/community/following` manages joined and followed communities and shows a combined feed for follows. Overlapping selections return each post once. Leaving does not unfollow, and unfollowing does not end membership. A user can choose Off, Digest or All posts while either relationship exists. Removing both resets the preference. KW-802 stores notification preferences only. It does not send notifications.

The initial catalogue is a curated UK subset. Geography is a browsing hierarchy. Countries and regions can contain localities. Cities and towns share the canonical locality identity level. Only an explicit neighbourhood row under a locality represents a neighbourhood. Districts are distinct and may sit directly under a region when their boundaries do not align with localities. Selecting a neighbourhood never infers a district. Topics have no geographic parents. The catalogue uses normalized names within a parent and kind, and unique outward codes. Space identifiers and parentage are immutable. Extend the catalogue through reviewed migrations, using only broad public labels. Keep the [unconfigured preview](../../apps/web/app/community/preview.json) aligned with the seed catalogue. A database test checks parity.

The subscription table has RLS and no client grants. Directory responses include only the caller's flags. No public roster or membership count exists. The preference RPC binds each update to the current authenticated account and serializes concurrent changes per account and space. Notifications default to off. The public badge on a post identifies the selected discussion area or topic. It makes no claim that the author lives there. Posts remain visible after leaving. A root draft requires current membership to publish and comments inherit the root's space.
