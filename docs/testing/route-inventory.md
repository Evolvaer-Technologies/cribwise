# KW-101 · Route inventory

23 page entries and three handlers at a6c8c06, plus icon and unmatched-path handling. Cross-checked against production build output. All states below are **expected from source**. For observed results see [runtime checks](regression-baseline.md). Paths use Next dynamic segment notation.

Guest means public entry with transient state and optional signed-in persistence. Library means in-memory guest records or Supabase library via RLS. Profile means guest defaults or Supabase Auth metadata. Feed means Supabase REST published rows, samples without configuration, unavailable on failure. Demo means bundled examples and local interactions. Static means bundled content. External dependencies are shown with each source. Global optional session initialization applies throughout. Render means normal page load with no dedicated route loading screen. Dash means no separate state or dependency identified. No route-specific loading.tsx or error.tsx boundaries found.

| Path | Purpose and access | Source and external dependency | Loading | Empty | Error or limitation |
|---|---|---|---|---|---|
|/|Public discovery and navigation|Feed, library, demo|Await feed|Example pair below two homes|Fallback can mask supply issues|
|/login|Public email login or mode=signup|Supabase Auth, Google, Apple|Provider lookup and submitting|Blank form|Disabled preview without settings, auth errors|
|/signup|Public registration alias|Local redirect|Redirect|—|Depends on /login, carries invite|
|/auth/return|OAuth completion, valid session needed for success|Supabase Auth, session storage|Finishing sign-in|Missing session gives retry|Cancellation links back|
|/onboarding|Guest setup|Profile, Photon, OSM tiles|Profile and map initialization|Areas optional|Lookup or save failure, remote map dependency|
|/profile|Guest overview and edit=budget|Profile, area services|Profile resolution|Guest defaults|Account update can fail, guest changes temporary|
|/register|Guest area chooser|Profile, area lookup|Preference resolution|No chosen areas|Lookup limitations, not signup|
|/houses|Public browse, q and sample=1|Feed, profile, library, image hosts|Await feed|No published homes or no matches|Unavailable message, first page only|
|/saved|Guest saved items|Library and feed|Await feed and marks|Empty saved list|Missing catalogue IDs may disappear|
|/compare|Public demo or homes selection|Demo or feed, optional signed-in OpenAI via Supabase|Resolve IDs, pending question|Under two available prompts browse|Unavailable listings, local answers with no key|
|/create|Guest wizard|Library, optional session storage, extract and remote images|Library, reading links and saving|Two blank options|Required names, import or save error|
|/my-comparisons|Guest list, account backup|Library and local JSON file|Library resolution|Create prompt|Invalid backup or library error|
|/my-comparisons/[id]|Guest or owner detail|Library and photo hosts|Resolve library|Unknown or lost record|Save failure, guest refresh loses record|
|/my-comparisons/[id]/edit|Guest or owner edits|Library, extract and images|Resolve draft|Missing record|Validation or write failure, explicit save|
|/examples|Public sample browser|Bundled comparisons, library|Render and hydrate|Filters may yield none|Fictional examples only|
|/c/[publicId]|Public example detail|Public fixtures, library and demo poll|Resolve ID|Unknown ID goes to not-found|No private records or live counts|
|/budget|Guest budget planner|Demo homes, profile|Resolve preference|Zero homes within limit|Illustrative expenses and peers|
|/groups|Public simulated board|Demo context|Render|Seeded activity|No durable chat or ballots|
|/groups?private=1 or /groups?invite=…|Account group management or invite|Supabase Auth, tables and RPC|Session and membership lookup|No groups or sign-in prompt|Missing configuration, rejected or expired invite|
|/community|Public demo discussions|Seeded questions, profile and local files|Render, attachment checks|No matching posts|Invalid image notice, no server publication|
|/how-it-works|Public walkthrough|Static and local guide tools|Render|—|Illustrations only|
|/style-guide|Public visual reference|Static CSS and local fonts|Render|—|Links to the component gallery|
|/style-guide/intelligence|Public demonstration components|Synthetic values and local fonts|Render|Unknown amounts, missing sources, stale and partial states|Axe and visual regression checks|
|/privacy|Public disclosures|Static and outbound links|Render|—|External links independent|
|/terms|Public terms|Static and outbound links|Render|—|Static copy|
|/icon.svg|Public metadata icon|Local SVG|Asset request|—|Asset only|
|Unmatched paths|Public not-found UI|app/not-found.tsx|Resolve path|Missing resource|No recovery of lost guest records|

| API path | Purpose and access | Source and external dependency | Loading | Empty | Error or limitation |
|---|---|---|---|---|---|
|GET /api/public/comparisons/[publicId]|Public example JSON|Bundled lookup|Resolve ID|Unknown 404|Successful response cached 60s|
|POST /api/extract|Public link preview|Node DNS, HTTP(S) listing host, Cheerio|Fetch and parse|Sparse fields possible|400 malformed or too long, 422 fetch/parse failure, no JS rendering|
|POST /api/comparison-question|Signed-in question classification|Supabase Auth and OpenAI Responses|Verify token and await model|Blank question 400 after token presence|503 configuration, 401 auth, 413 declared size, 429 quota, 502 upstream or invalid result|
