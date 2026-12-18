# KW-106 · Data origin and demo isolation

## Classification

Origin describes how a record entered Kribwise. Verification, publication, consent and access each require their own evidence. An origin supplied by a browser or a backup cannot grant access. Supabase authentication and row-level security continue to govern private records.

| Origin | Assignment and handling |
| --- | --- |
| `demo` | Static examples, simulated counts and every interaction inside those examples. Render locally, never persist in account tables, count as real engagement or send for inference. |
| `user_private` | Manual and imported personal comparisons, including guest creations. Options and decisions inherit the parent boundary. Only account saves go to the personal library. |
| `user_shared` | Explicit private group copies, classified when read from the group table. Membership controls visibility. Removing a personal record leaves the separate copy intact. |
| `community_public` | Reserved for future intentionally published community records. The current community has none. |
| `published_listing` | Catalogue adapter reading published rows. Publication does not establish the accuracy of a price or other fact. |
| `official_source` | Reserved for separately identified official inputs. |
| `derived_intelligence` | Reserved for outputs with traceable source records. Excluded from automatic reuse. |

## Provider and route audit

Previously FlatDemoProvider owned the profile, pending listing and demo state above an identity-keyed library. Account transitions could retain simulated activity. Example saves and tray changes used the same account operations as published homes, and the budget demo could update profile metadata.

- `app/account-session.tsx` owns the profile subscription. The guest or user key scopes the pending listing, LibraryProvider, FlatDemoProvider and route state. Login, logout and account changes remount these together. Library reads ignore late responses after unmount. Guest comparisons never transfer into an account. Optional draft recovery remains scoped to its owner in session storage.
- `app/flat-demo.tsx` has no database client, profile mutator or library dependency. It receives only the anonymity default, budget visibility and the weekly limit when sharing was opted into. Demo overrides never initialize onboarding or profile saves. Use the profile budget editor to persist a real change. Community uses Anonymous or fictional Maya Patel, never the account name or year.
- Homepage, Compare, Budget and Flat 4B share in-memory simulation state. Demo bookmarks and shortlists have independent collections. Refresh or identity change clears them. Community posts, replies, photos, likes, bookmarks and public poll choices can also disappear on navigation. Copying a demo link shares only the group route or canonical public example ID.
- `/groups` opens the demo. `/groups?private=1` and invitation routes open the account flow. The group sharing picker only accepts personal comparisons. Selected options are copied without the personal decision. No demo invite, message or vote uses a group RPC.
- `/examples` links to My comparisons instead of rendering private records and photos. Area preferences can locally filter examples. Homes can filter against a personal budget. Neither action publishes those preferences. Manual entry and listing import remain separate through `/create`. Public comparison lookup searches only the static demo collection and projects allowed fields.
- `app/library.tsx` requires published origin and a non-staging UUID for house and tray changes. Legacy example bookmarks and short sample IDs are ignored on read and excluded from tray clears. Historical rows are untouched. Backup restore, draft recovery and comparison saves reject explicit incompatible origins before normalization. Untagged legacy personal shapes remain readable. Manually retyped or deliberately relabelled content cannot be identified reliably from names or prices.
- `lib/data-origin.ts` defines the analytics and intelligence gates. Supply the full source list before aggregation or transformation. Empty, unclassified, private, shared, demo and derived inputs fail closed, including mixed batches. Only published listings, official sources and future public community records pass the origin check. Apply separate access, consent, freshness and quality checks. Reconstruct origins from trusted sources at any future server ingestion boundary. Never infer provenance from a client flag alone.
- ComparisonInsight checks eligibility before rendering or submitting free-text AI. Demo suggestions and calculations run locally. Only the authenticated published path can send the typed question through this UI. The classifier accepts text and cannot identify manually pasted demo text. There is no production engagement collector or community ingestion service today. Future consumers must apply these gates before counting events or building datasets. AI operational usage counters are separate from engagement.

## Seed inventory

### Homes and comparisons

Flat 4B starts with Oak House, The Mill and Victoria Court. The budget breakdown adds illustrative weekly food (£35), going out (£20) and travel (£10). Homes, landing cost previews and guide tools reuse the catalogue or its first pair.

The 32 entries in `app/houses/catalog.ts`, in order, are Oak House, The Mill, Harbour Loft, Kelvin Court, Maple House, Wilmslow Road Semi, Moss Lane House, Quay Studios, Rusholme Flat, Sefton Place, Tyne View, Millbrook Cottage, Birch Terrace, Oxford Road Rooms, Peel Park Flat, Elm Grove, Park View, Canal Court, Rowan Terrace, Victoria Mews, Meadow Lane, Leith Walk Studio, Regent Gardens, Palmeira Court, Meridian Wharf, Cedar Lodge, Riverside Rooms, Ferry Lane Flat, Minster Place, Botanic Avenue, Albert Road House and Brook Street Studio.

`infra/staging/catalogue.sql` separately seeds Oak House, The Mill and unpublished Draft control with UUIDs ending 001–003 under `10100000-0000-4000-8000-000000000`. The adapter excludes those exact IDs. A staging-only response opens the standard sample catalogue. Mixed feeds retain real rows. Future synthetic fixtures need the same isolation before use.

`lib/demo-comparison.ts` contains 142 public examples. The first seven pairs are listed below.

| Public ID | A | B |
| --- | --- | --- |
| demo | Juniper House | Alder Court |
| city-or-campus | Canal View | Campus Mews |
| room-or-studio | Willow Rooms | Quay Studios |
| close-or-spacious | Elm Place | Brook House |
| bills-or-budget | Maple Court | Park Lane Rooms |
| short-or-long | Harbour Studios | Cedar Rooms |
| private-or-shared | Station House | Garden Flats |

The remaining 135 IDs follow `sample-{area}-{n}`. Area indices 1–9 correspond to Hulme, Rusholme, Fallowfield, Manchester city centre, Salford, Salford Quays, Withington, Oxford Road and Moss Side. In each area, append the number n to both names for each pair.

| n | A | B |
| --- | --- | --- |
| 1, 6, 11 | Oak House | River Court |
| 2, 7, 12 | Maple Rooms | Station Studios |
| 3, 8, 13 | The Lantern | Garden Place |
| 4, 9, 14 | Cedar House | Bridge Apartments |
| 5, 10, 15 | Willow Court | Parkside Rooms |

Each ID has fictional A/B votes from `lib/sample-poll.ts`. For the unsigned 32-bit rolling hash h starting at zero and multiplying by 31 before adding each character code, A gets 35 + (h mod 96) and B gets 30 + (floor(h / 97) mod 91). Percentages derive from those counts. One optional local vote, reason and comment belong to the simulation.

### Group activity

| Member | Weekly limit | Initial vote |
| --- | --- | --- |
| Maya | £130 | The Mill |
| Jonas | £140 | The Mill |
| Priya | £150 | Oak House |
| Sam | £125 | Pending |

The initial tally is Oak House 1, The Mill 2 and Victoria Court 0. Sam's local vote updates the demo and adds a temporary activity entry. The homepage and comparison board reuse this state.

`app/groups/group-board.tsx` seeds four activity entries and three chat messages.

- 2h ago — Maya voted for The Mill.
- 5h ago — Priya commented on Oak House, “Walking distance to the library!”
- Yesterday — Jonas added Victoria Court.
- 2 days ago — Sam was invited to the group.

> Oak House has a garden
>
> But The Mill is £818 cheaper
>
> Fair. Let’s vote!

### Community

`app/community/questions.ts` supplies the feed and homepage preview. Each question has one illustrative answer. Counts are independent display values, with no corresponding voter accounts or reply history.

| ID | Author | Question | Votes | Answers | Sample reply topic |
| --- | --- | --- | ---: | ---: | --- |
| 1 | Anonymous | Is it worth paying £600 deposit with a 44-week contract? | 24 | 14 | Move-in costs |
| 2 | Jonas K. | Does bills included usually mean unlimited broadband? | 60 | 6 | Written speed and usage limits |
| 3 | Anonymous | How early is too early to start looking for next year? | 33 | 31 | October shortlist and viewings |
| 4 | Aisha R. | Anyone lived near Salford Quays? Is the commute really 24 mins? | 69 | 9 | Morning bus timing |
| 5 | Alex | Would you pay more rent for a shorter commute? | 17 | 8 | Fares and rush hour |

The simulated room populations are Manchester renters 128, Leeds renters 64, Guarantor help 41 and Budget hacks 96. Trending labels are fixed topics. Audience choices including Flat 4B are previews only.

## Validation and limits

Run `npm run test:unit`, `npm run test:integration` and `npm run test:e2e` under Node 22. The isolation suite mocks Supabase auth and records library and metadata writes, including positive controls for personal saves. Catalogue tests mock fetch. Browser tests build with isolated settings and check guest manual entry, editing, public examples, simulated community labels and the private login boundary. These checks do not exercise a live OAuth exchange or change database policies. No data migration or production cleanup is part of KW-106.
