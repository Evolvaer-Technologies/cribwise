# Kribwise technical audit

18 December 2026 · Git revision `a6c8c06` · Repository review

## Decision summary

Keep the existing comparison workflows and Supabase access model. The strongest foundations are private comparison records, editable imports, published listings, membership controls and deterministic explanations. The main constraint is that the same home has different representations and cost assumptions across these flows. A shared identity and explicit price units should precede any combined ranking.

**The community feed, group votes and chat cannot supply real community evidence today.** The private group database stores membership and comparison snapshots. The interactive social boards use examples and browser state. Feeding those examples into recommendations would manufacture consensus.

**First priorities** are regression coverage for privacy and arithmetic, resource limits on import and AI requests, and a read-only Property Passport that preserves source and uncertainty. Keep the current product usable without an AI key.

### Scope and confidence

Reviewed tracked source, workspace manifests, migrations, configuration, CI and README. Paths below are relative to `apps/web` unless prefixed with a repository directory. Direct `tsc --noEmit --incremental false` ran without diagnostics against installed dependencies on Node 26.13.1. This bypassed Next route generation. No production build, live database inspection, OAuth exchange, external service calls, device tests, penetration testing or dependency advisory scan was performed. Findings describe the checked-in implementation. Deployment settings, data quality and runtime behaviour remain unverified.

| Classification | Meaning |
|---|---|
| Functional | A complete code path exists for the stated scope, subject to configuration. |
| Partially implemented | Useful interactions exist but a material part of the workflow is absent. |
| Placeholder | Illustrative content or simulated results. |
| Missing | No implementation found in this repository. |
| Requiring improvement | Working behaviour has a specific reliability, usability or scaling concern. |

## 1. Architecture and technology

| Repository location | Responsibility |
|---|---|
| Root | Private npm workspaces, shared lockfile, Node ≥22, development, build, start, typecheck and Apple configuration scripts. Internal names include `cribwise` and `@evolvaer`. Preserve existing identifiers during product changes. |
| `apps/web/app` | Next.js App Router. Server pages obtain catalogue data and configuration flags. Client components manage forms, filters, charts and session state. Route handlers cover extraction, question classification and public comparisons. |
| `apps/web/lib` | Browser Supabase client, area lookup, comparison normalization, public fixtures, question contract and server-only responsibilities under `server/`. |
| `packages/contracts`, `packages/design-tokens` | Public comparison TypeScript contract and CSS variables. Private options, catalogue homes and group JSON still have separate definitions. |
| `infra/migrations`, `scripts`, `.github/workflows` | Supabase SQL, Apple settings diagnostic and web checks. No separate worker, ingestion service or deployment stack found. |

Web manifest declares Next 16.4.6, React and React DOM 19.3.1, TypeScript 5.9.3, Supabase JS 2.119.2, Cheerio 1.2.0, ipaddr.js 2.5.0, Leaflet ^1.9.4, Tailwind and its PostCSS plugin 4.3.5, and locally bundled Inter and Poppins via Fontsource. Native fetch and Node HTTP/DNS cover integrations. Most presentation lives in hand-authored CSS.

`app/layout.tsx` mounts the shared frame and `FlatDemoProvider`. The latter connects profile identity, `LibraryProvider` and simulated household state. `app/library.tsx` handles comparisons and saved IDs. Client components call Supabase directly for private data, so database policies are central to authorization. Server catalogue reads use the publishable key. Public examples come from a separate lookup. **Requiring improvement** — separate demo state from account providers incrementally and move common domain types out of UI modules. For example, server listings import a type from `app/houses/catalog.ts`.

## 2. Database and authorization

All six application tables use row-level security (RLS) in the supplied migrations. Names below omit the common `public.cribwise_` prefix. The SQL describes intended state only.

| Migration and table | Relationships, constraints and permissions |
|---|---|
| 001_private_groups.sql · groups | UUID group with owner referencing Auth users. Authenticated users create their own groups. An insert trigger creates owner membership. Members read their groups. |
| 001 · group_members | Group/user join with owner or member role and user lookup index. Members see membership for their groups. A private helper resolves current membership. |
| 001 · group_comparisons | Group and creator references, title and two JSONB options with basic shape checks. Group/time index. Membership governs reading and creation. Creator policies govern updates and deletes. |
| 001 · group_invites | UUID token, group and creator references, expiry and acceptance state. Authenticated RPCs handle owner invitations, single-use acceptance within seven days and owner removal of ordinary members. |
| 002_published_listings.sql · listings | UUID, name, area, positive rent, nonnegative bills and optional deposit, 1–104 weeks, commute text, beds, garden, move month, six permitted sources, HTTPS links, priority and publication flag. Anonymous and authenticated reads only for published rows. Partial ordering index. |
| 003_account_library.sql · library | Primary key (user_id, kind, item_id). Auth owner-only CRUD using both visibility and write checks. JSONB object and updated timestamp. Comparison payload checks ID and at least two options. House, example and tray records store marks. |

Auth user and group foreign keys use cascading deletes. Removing membership revokes future member reads but does not erase copies already received. Deleting an owner account can cascade through the group. Define ownership transfer and test deletion before introducing self-service account removal. Library IDs have no listing FK. Unpublished or displaced catalogue entries can disappear from saved views. Group copies have no update relationship to personal drafts. JSON constraints do not validate every nested field. No schema for property history, community, votes, messages or cost scenarios exists.

## 3. Feature inventory

### Identity, discovery and personal records

| Feature | Status | Evidence and limits |
|---|---|---|
| Email registration, login, session and sign-out | Functional | `app/account/`, `lib/supabase-browser.ts`, `app/onboarding/profile.ts`. Supabase email/password and auth-state listener. Missing configuration leaves preview forms disabled. |
| Google and Apple sign-in | Functional | `account-form.tsx`, `app/auth/return/page.tsx`. Provider availability and redirect allowlists require setup. Session storage carries pending invitation context. Apple diagnostic checks settings only. |
| Onboarding and profile | Functional | `app/onboarding/`, `app/profile/`. Area choices, weekly budget, display name, label and visibility preferences. Signed-in values use editable Auth metadata under `cribwise`. Guest preferences are transient. Never derive permissions from these preferences. |
| Password recovery and self-service account deletion | Missing | No dedicated in-app completion flows found. Document support and data lifecycle before expanding private records. |
| Area search and map | Functional | `lib/areas.ts`, `lib/area-search.ts`, `app/onboarding/area-map.tsx`. Area lookup and Leaflet map. No route-time calculation service found. |
| Homepage, guide, style guide, examples, privacy and terms | Functional | `app/homepage.tsx`, `how-it-works/`, `style-guide/`, `examples/`, `privacy/`, `terms/`. Public guidance and sample content. Revisit disclosures when data flows change. |
| Catalogue and house search | Functional | `lib/server/listings.ts`, `app/houses/house-feed.tsx`. Published rows sorted by priority then ID. Text, area, source, move, beds, rent and amenity filters, budget match and cost/commute sorting. Sample mode with both settings absent. Configuration or read failures return unavailable. Homepage can show an illustrative pair. |
| Catalogue publishing and refresh | Partially implemented | Manual Supabase publication. No app editorial queue, automated provider sync, duplicate reconciliation, freshness history or pagination beyond the returned page. |
| Saved houses, saved examples and comparison tray | Functional | `app/saved/`, `app/library.tsx`, `app/compare/selection.tsx`. Account marks persist. Selected IDs resolve against the current catalogue. Guest marks are temporary. |
| Create, edit and review | Functional | `app/create/`, `app/listing-entry.tsx`, `app/my-comparisons/`. Two or more options, notes, up to eight photos per place, journey details, review flags and private choice with reason. Changes invalidate review. Review means renter confirmation. |
| Draft continuity and backup | Functional | `app/create/draft.ts`, `my-comparisons/my-comparisons.tsx`, `lib/local-comparisons.ts`. Optional identity-scoped session recovery for one unfinished draft. Completed guest records disappear on reload or identity change. Account JSON export, restore as new copies and print. Account writes do not silently fall back to guest storage. |
| Public comparison links and API | Functional | `app/c/[publicId]/`, `lib/public-comparisons.ts`, `app/api/public/comparisons/[publicId]/route.ts`. Known public examples only. Unknown ID returns 404, success cache lifetime 60 seconds. No personal draft publication path. |

### Imports and property evidence

**Partially implemented.** `POST /api/extract` receives a URL, fetches the public page through `lib/server/safe-listing-fetch.ts` and parses HTML, structured metadata and text with `extract-listing.ts`. Candidate fields include name, area, weekly rent, deposit, bills, internet, room type, weeks and photos. Users can correct results and retry on edit. The weekly parser recognizes explicit GBP weekly formats, skips “from” candidates and requires one distinct accepted price. Monthly-only, script-rendered, blocked and multi-unit pages need manual checks. An extracted price does not establish whether it applies to a room or a dwelling.

**Missing.** No durable per-field evidence, retrieval date, source version, change detection, canonical property/unit identity or provider ingestion pipeline. Rightmove, Amber, SpareRoom, StuRents, Unite Students and OpenRent are catalogue labels. No dedicated partner API clients were found. Keep private imports separate from publication.

### Comparison and money

| Workflow | Status | Actual semantics |
|---|---|---|
| Selected homes and chart/table comparison | Functional | `app/compare/{selection,compare-board}.tsx`. The homes query selects catalogue IDs. Plain `/compare` uses the demo board. Weekly and contract views, bar/pie/table presentations. |
| Catalogue totals and rankings | Requiring improvement | `app/flat-demo.tsx` and `compare/comparison-insight.tsx`. Add rent and bills rounded separately to pence, multiply by weeks for contract spend. Deposit separate, unknown deposit nullable. Zero extra bills interpreted as inclusive. Whole-pound display can hide differences used for ranking. |
| Private planner and journey summary | Functional | `app/my-comparisons/[id]/local-comparison-view.tsx`. Rent × weeks when known. Temporary weekly bills estimates, separate deposits, inclusion states and same-mode journey comparisons. Missing data can remain unknown. |
| Budget board | Partially implemented | `app/budget/budget-board.tsx`, `app/flat-demo.tsx`. Interactive budget with simulated peers. Chart assumes £35 food, £20 going out and £10 travel weekly. Onboarding approximates monthly budget as weekly × 52 / 12. |
| Household affordability | Missing | No general per-room versus whole-home basis, variable household shares, dated cash flow, recurring versus one-off schedule, or configurable currency conversion. |

A useful regression fixture is Oak House at £142 × 51 = £7,242 versus The Mill at (£128 + £18) × 44 = £6,424. Oak House costs £4 less weekly while The Mill costs £818 less over its shorter contract. Show both periods and the seven-week difference. A shorter contract may leave a coverage gap. Keep returnable deposits outside spend and visible in move-in cash.

### Community, collaboration and messaging

| Feature | Status | Evidence and scope |
|---|---|---|
| Community questions, replies, likes and bookmarks | Partially implemented | `app/community/community-feed.tsx` initializes state from `questions.ts`. Local compose, topic/search filters, latest/popular/unanswered/mine/saved, replies and toggles work. New posts are visible only locally and lost on remount. |
| Anonymous posting, rooms, audiences and attachments | Partially implemented | UI selects identity and audience and checks up to four local images, 10 MB each. No server audience enforcement, media persistence or anonymous identity isolation for posts. |
| Online counts and example engagement | Placeholder | Hard-coded online values and seeded questions. Exclude from evidence and analytics. |
| Private groups and invitations | Functional | `app/groups/page.tsx` selects `groups-client.tsx` with private or invite query parameters. Group creation, acceptance, member lists and owner removal use migration 001. |
| Sharing into private groups | Functional | New pair or two selected options from a personal comparison. Copies facts, notes, photos and journey details. Private decision stays separate. Creator can remove the group copy. Deleting the personal comparison leaves the copy. |
| Group voting and chat | Partially implemented | Plain `/groups` renders `group-board.tsx`. Votes and appended messages use `FlatDemoProvider`. No durable ballots, message delivery or cross-member synchronization. |
| Activity, peer budgets and public polls | Placeholder | Seeded activity, people and votes. `lib/sample-poll.ts` derives illustrative counts from public ID. `app/c/[publicId]/demo-vote.tsx` is a demo. |
| Moderation, reporting, trusted aggregation and notifications | Missing | No corresponding tables or processing service. Community content cannot yet be used as verified property evidence. |

### AI and external services

**Functional within a narrow scope.** Suggested prompts and deterministic answers in `app/compare/comparison-insight.tsx` work locally. The assistant filters its own eligible homes by weekly ceiling, handles ties and missing deposits, and can surface trade-offs. Charts retain the full selection.

**Functional when configured.** `POST /api/comparison-question` verifies a Supabase bearer token, accepts up to 300 characters and calls OpenAI Responses with `gpt-4.1-mini`, structured output, `store: false`, 100 output tokens and a 12-second timeout. Only question text and classification instructions/schema are sent by this route. `lib/comparison-question.ts` checks topic and ceiling. Topics cover weekly, contract, deposit, bills, journey, viewing checks and unsupported requests. The browser supplies the figures. Free text can itself contain private information. A valid response shape cannot ensure correct interpretation.

**Missing.** No retrieval over community evidence, personalized evidence citations, general chat backend, trained property scoring service or AI-based listing extraction. Preserve the existing unsupported outcome and local fallback.

| Other external boundary | Data and operational dependency |
|---|---|
| Supabase Auth, REST and RPC | Browser sessions, user metadata, library, group records and server catalogue reads. Google and Apple via Auth. Public URL and publishable key required. |
| Photon at komoot.io and OpenStreetMap tiles | Search text and map viewport requests can disclose location interests. Photon fetch omits credentials and referrer. Verify provider capacity and attribution before increasing usage. |
| Listing and image hosts | Server retrieves public HTML. Direct remote images expose viewer network information to hosts. Links may expire. No uptime or content guarantees in the repository. |

## 4. Branding, mobile and accessibility

**Functional design foundations.** `app/layout.tsx` loads Inter 400–700 and Poppins 700. `app/type.css` defines fluid sizes, ink #12121b, blue #304ffe, yellow #ffda51, pink #ff79a8 and green #219c70. `app/landing.css` and `app/site-frame.tsx` supply the distinctive display headings, rounded controls and marketing layout. `packages/design-tokens/tokens.css` supplies teal #006b60, mint #5eead4, navy #102a43, light canvas #f4faf9, dark canvas #0d2233 and 12px radius. Preserve both visual contexts and the Kribwise wordmark.

**Theme management requires improvement.** System mode follows prefers-color-scheme. `app/theme-switch.tsx` sets or removes the root data-theme attribute and observes changes. No durable preference write there. Dark values appear in both media and explicit selectors. Fixed accents and route-specific rules need contrast checks across both frames. Document semantic aliases in the style guide before consolidating styles.

**Mobile and accessibility require improvement.** Strengths include en-GB, skip link, visible focus, labelled controls, current-page navigation, native dialogs, some 44px controls, a chat log and comparison tables alongside charts. `app/compare/compare.css` adjusts layouts at several widths with horizontal tables and a sticky first column. `mobile-nav.tsx` omits auth and onboarding and links Groups to the demo while the root masthead links to private groups. Give both destinations explicit labels.

Verify at 320, 375, 768 and 1280 CSS pixels with long names, zoom, software keyboard and enlarged text. Test skip targets, drawer and dialog focus return, keyboard access to table overflow, text alternatives to maps and charts, status announcements, colour-independent vote states, reduced motion and bottom navigation overlap. Include both themes, VoiceOver and NVDA. No accessibility conformance claim follows from static inspection.

## 5. Prioritized engineering risks

Priorities reflect potential impact and exposure inferred from code. No incident or successful exploit was observed.

| Priority | Finding and consequence | Recommended control and verification |
|---|---|---|
| High | Import is public. The handler buffers text before its 2,000-character check. Outbound requests consume server resources and raw exception messages can reach users. | Preserve HTTP(S), standard ports, DNS address checks, pinned lookup, redirect revalidation, three-redirect cap, HTML checks, 1 MB cap and 8-second socket timeout. Add ingress byte and concurrency limits, shared quotas, total deadline including DNS, sanitized errors and controlled fixture tests. |
| High | AI throttling uses a process-local Map with eight requests per user per minute. The 4,096-byte check relies on declared length. Multiple instances or restarts change enforcement. | Bound streamed input, share quotas, monitor spend and latency, avoid logging raw questions, test missing credentials, timeouts and fallback. |
| High | RLS is the primary private-data boundary. Demo audience controls have no server equivalent. Group copies may contain notes, photos and destinations. | Test anonymous, creator, second account, member and removed member on every operation. Preview exact shared fields, default sensitive fields off for future flows, protect invite URLs from logs and preserve separate deletion controls. |
| High | Per-person weekly catalogue figures, categorical private bills and illustrative spending can yield misleading combined rankings. | Require explicit basis, period, household scope, estimated status and missing-value semantics. Test pence, ties, incomplete data, coverage gaps and uneven shares before unifying totals. |
| Medium | Catalogue uses no-store and a five-second timeout, without pagination. A thrown validation error in one mapped row makes the entire feed unavailable. Client filtering only sees the returned page. | Add stable paging and server filters, isolate invalid rows with monitoring, and define a publication-aware cache policy. Test saved IDs outside page one and withdrawn listings. |
| Medium | Library loads every payload in batches of 500. A normalization count mismatch rejects the load. Whole-record writes create stale-edit risk. | Load summaries first, isolate unreadable records without losing backups, add version checks and test concurrent edits and large libraries. |
| Medium | Session snapshots, OAuth return state, exported JSON, remote photos and map traffic cross different privacy boundaries. | Test identity changes and expiry, disclose recipients at entry, minimize precise location, define retention and deletion, and review deployed response headers and media policy. Keep privileged keys server-side. |
| Medium | Public demo, houses and landing assets occupy about 16.7 MB on disk combined. This is not a page transfer measurement. Multiple global styles and shared client state complicate performance attribution. | Measure route bundles, image transfer, layout shifts and interaction latency on mobile. Optimize measured hotspots and lazy-load optional maps and charts where useful. |

Additional debt includes duplicate weekly sums in budget and insight components, parallel local and catalogue comparison views, text commute sorting via parseInt, separate public and group option shapes, and two navigation implementations. Introduce adapters and parity fixtures before removing duplication. Do not rename database prefixes, package scope or browser storage keys as part of a branding exercise.

## 6. Tests, build and release

| Capability | Status | Evidence |
|---|---|---|
| Static checks and production compilation | Functional configuration | `.github/workflows/web.yml` runs on push and pull request with read-only contents permission, Ubuntu, Node 22, npm cache, `npm ci`, `npm run typecheck` and `npm run build`. Typecheck generates Next route types then runs TypeScript. |
| Behavioural automation | Missing | No tracked unit, browser, SQL policy, integration, accessibility or visual regression suites or test scripts found. No lint stage in web CI. README supplies manual checks. `scripts/check-apple.mjs` is a configuration diagnostic. |
| Deployment | Partially implemented | README describes Node server build/start and Vercel project root `apps/web` with outside-workspace access. SQL is applied manually. No tracked automated migration, environment promotion, deploy, rollback or post-deploy smoke workflow found. |

Environment contract includes `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` before build and optional server `OPENAI_API_KEY`. Check provider callbacks and confirmation destinations per environment. CI compilation alone cannot demonstrate configured services. Add a disposable database migration run from empty state, a seeded upgrade check and a second-account isolation test. Keep external provider responses mocked in regular CI and use designated staging accounts for smoke tests.

## 7. Reuse plan for the four proposed capabilities

| Capability and current status | Reuse | Introduce incrementally |
|---|---|---|
| Property Passport — partially implemented foundations | Listing catalogue and feed, `LocalOption` normalization, editable extraction, review invalidation, gallery, saved IDs and public contract conventions. | Distinguish building, unit/room, offer and dated observation. Map current IDs to stable references. Keep source URL, observed time, evidence and review state per fact. Separate private notes from publishable facts. Allow uncertain matches and manual correction. |
| True Cost Engine — partially implemented foundations | `total`, `weeklyTotal`, private planner, budget controls, charts, money formatting and deposit handling. | One deterministic calculator returning itemized amounts, units, assumptions and gaps. Use integer minor units, explicit rounding, actual term and comparable horizon. Separate ongoing spend, one-off costs, recoverable cash and move-in requirement. Preserve estimates as optional. |
| Community Intelligence Engine — missing | Feed, question cards, tags, replies, attachment preview, membership checks and existing RLS patterns. | Add scoped posts, comments, reactions, reports, moderation and controlled media. Link observations to a property or area with dates. Aggregate only eligible evidence with minimum counts, recency, disagreement and source links. Enforce audience before aggregation and suppress identifying small samples. |
| Contextual Explanation Engine — partially implemented foundations | Question schema, authenticated classifier, deterministic ranking, trade-off copy, missing-data prompts and profile preferences. | Compose explanations from authorized passport facts, versioned cost outputs and eligible community summaries. Show assumptions, dates, supporting facts, uncertainty and what would change a result. Let renters correct inferred intent. Keep numbers deterministic and offer key-free explanations. |

Use optional needs and household composition across all four. A student may compare term coverage, a professional may compare work journeys, a family may need bedroom and accessibility filters, a couple may split whole-home rent unequally, an international newcomer may need clear GBP periods and move-in requirements, and a shared household may need room-specific liabilities and private budgets. Ask for relevant constraints directly. Avoid inferring them from profile labels or exposing personal budgets to other members by default.

## 8. Incremental implementation and release gates

1. **Establish a baseline.** Capture current screens and outputs for sample, guest, signed-in, unavailable-feed and private-group paths. Add arithmetic, import, backup round-trip and RLS tests. Address request limits and distinguish demos in navigation. Gate on unchanged private/public separation and working no-key mode.
2. **Introduce read-only passports.** Add versioned adapters and additive tables behind a feature flag. Start with published records and independently scoped private options. Keep old links, library IDs, JSON exports and source records intact. Verify mapping completeness, ambiguous matches and permission boundaries before enabling writes.
3. **Run cost calculations side by side.** Compare legacy and proposed results on fixtures and opt-in staging data. Explain every difference, especially zero versus unknown bills and rounding. Release itemized totals first, then monthly and household scenarios. Keep existing charts and planner available during rollout.
4. **Connect real collaboration in small steps.** Pilot private posts and replies with membership checks. Add audited moderation and attachment controls before broader audiences. Introduce one ballot per eligible member per poll and scoped message history independently. Verify revocation, concurrent votes and deletion. Never migrate seeded engagement into production evidence.
5. **Release evidence-backed explanations.** Start with passport and cost facts. Add community summaries only after privacy and quality thresholds pass. Test unsupported questions, contradictory reports, missing inputs and provider failure. Require every displayed figure to reconcile with an accessible source and calculator version.
6. **Expand gradually.** Review task completion across renter types, mobile usability, error rates, latency and cost discrepancies using minimal telemetry. Roll back each feature by disabling its flag and retaining compatible reads. Rehearse database recovery before retiring old paths. Keep the wordmark, typography, palette, existing routes and familiar comparison interactions throughout.

This audit proposes changes only. No application code, migration, dependency or deployment configuration was changed.
