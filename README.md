# Kribwise web

Kribwise is a rental comparison app by Evolvaer. It includes fictional sample comparisons and a guest and account flow for creating your own.

Run with Node.js 22 or newer.

```sh
npm ci
npm run dev
```

Open [the local sample comparison](http://localhost:3000/c/demo). The home page and walkthrough are at `/` and `/how-it-works`. The appearance control offers System, Light and Dark.

Use `/create` to enter two or more places and `/my-comparisons` to reopen drafts. On the creation form, paste a public listing URL and choose **Extract details** to fill details that the page exposes, such as its name, area, weekly rent, bills, room type, and contract length. Check and edit the extracted facts before saving. Starting prices and ambiguous rent figures remain blank. Personal comparisons are never served by the public comparison route or API.

Open a draft and choose **Edit comparison** to correct its details or retry extraction from a listing link. Saving updates that draft in place.

Drafts can include up to eight listing photos per place. You can remove extracted photos or add photo links manually. A draft also calculates rent across the full contract where both weekly rent and contract length are known. You can save a private choice and an optional reason, then update or clear it later.

The saved comparison page has a cost planner for optional weekly bills estimates. It calculates rent plus entered bills for each contract and shows deposits separately. The estimates are temporary and are not saved with the draft.

You can also add a shared journey destination and a travel time and mode for each place. The summary compares times when both places use the same travel mode.

Each place has a user review checkbox. Changing its details, photos or shared journey destination clears that review marker so the updated information can be checked again. This marker records the user's own review, not independent verification by Kribwise.

`npm run typecheck` validates TypeScript and `npm run build` builds the production application. The workspace shares public comparison types and design tokens between packages.

Run `npm run mobile` for the [Expo mobile application](apps/mobile/README.md). Its tests and platform exports run separately through `npm run test:mobile` and `npm run bundle:mobile`.

## Personal library

Before deploying, run [003_account_library.sql](infra/migrations/003_account_library.sql) in the Supabase SQL editor. The migration enables row-level security and grants access only to authenticated owners. Each personal comparison holds its options, review flags, private decision and notes together. Houses, comparison tray entries and saved examples use separate rows. Account writes never fall back to local storage. Verify creation and export with a test account, then confirm a second account sees none of the first account’s records.

A new comparison in progress resumes automatically during navigation. “Keep progress after refresh” optionally stores one unfinished comparison, including links and notes, in session storage for the current identity. Finishing, discarding, disabling recovery or switching identity clears that snapshot. Edits to existing comparisons require an explicit save. Completed guest comparisons and preferences exist in memory only. Reloading, closing or changing identity clears them. Sign in before starting to save and export. Earlier browser records are neither deleted nor imported automatically. Before rollout, users of the previous version can export their existing comparisons and restore those files after signing in.

## Private groups

The group UI lives at `/groups`. It requires a Supabase project before account creation, invitations, or shared group comparisons can operate.

1. Create a Supabase project for Kribwise and enable email authentication.
2. Apply [the private groups migration](infra/migrations/001_private_groups.sql) to that project.
3. Copy `apps/web/.env.example` to `apps/web/.env.local`, then set the project URL and publishable key. The publishable key is intended for browser use. Keep secret or service-role keys out of this file.
4. Restart the web server.

Group comparisons are stored in a separate table guarded by membership-based row-level security. They are not served by the public comparison route or public API. Group invitations are single use and expire after seven days. Owners can remove members, which revokes their database access to group comparisons.

Once connected, a signed-in member can add a new comparison or choose a saved account comparison to share with a group. Sharing copies the place facts, photos and notes into that group's private table. It does not share the user's saved decision. The creator can remove a shared comparison from the group. The personal copy remains separate.

## Account pages

Visit `/login` to log in or switch to sign up. The `/signup` link opens the same screen with sign up selected. Both modes use the same Supabase project as private groups. Set the two public variables in `apps/web/.env.local` and restart or rebuild the web app. Without them the forms show a preview with submission disabled.

On the mobile web navigation, visitors can open Messages to find the sign-in prompt. Messaging requires an account and is currently available only as a preview when enabled.

### Social sign-in

1. In Google Cloud, create a Web application OAuth client. In Apple Developer, enable Sign in with Apple on an App ID and link a Services ID for web sign-in. In Meta for Developers, configure Facebook Login for your web app. Register `https://<project-ref>.supabase.co/auth/v1/callback` as the redirect URI for all three providers.
2. Enable each provider under Supabase Authentication → Providers. Enter the Google client ID and secret and the Apple Services ID and generated client secret (rotate every six months) there. For Facebook, enter the Meta App ID and App Secret in Supabase. Keep provider secrets out of the browser app.
3. In Supabase Authentication → URL Configuration, allow `http://localhost:3001/auth/return` and the matching path on the production origin. Adjust the port to match development. Also allow `/onboarding` and `/groups?invite=…` on those origins for email confirmation.
4. Refresh signup. Google appears when enabled. Apple and Facebook remain visible and marked unavailable until enabled in Supabase. Test each provider with a regular visit and a private group invitation. The browser keeps the invitation in session storage during the redirect.

Run `npm run check:apple` from the repository root to see the Apple web domain and return URL for the configured Supabase project. This checks public settings only. Follow the [Supabase Apple setup guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple) with an Apple Developer team. Put the web Services ID first in Supabase’s Apple client IDs. Keep the signing key outside the repository.

After enabling Apple, test both account tabs with an Apple ID. Check that sign-up returns to onboarding, login opens private groups, and either mode preserves a group invitation. Cancel once to verify the retry link.

## Onboarding

New signups without an invitation return to `/onboarding`. Invitation links keep the existing group acceptance flow. Finishing setup opens `/profile`. The Profile and Preferences links open the same overview, where users can edit individual settings. Guest preferences last for the current visit only. Signed-in users save area choices, the weekly limit, display name, optional profile label and visibility defaults in Supabase Auth user metadata under `cribwise`. These editable fields are for personalisation only. A reload fetches the latest account preferences. Guest preferences are separate and are never copied automatically. The demo group and community use those settings without publishing them. Creating and joining real groups requires a signed-in Supabase session.

## Published homes on the homepage

The homepage, Houses, Saved house count and selected-house comparisons read the same public Supabase catalogue. The voting example is a demo.

1. Apply [002_published_listings.sql](infra/migrations/002_published_listings.sql) once in the Supabase SQL editor. It can run independently of the private groups migration.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `apps/web/.env.local` and in the hosting project's environment. Use the project URL without a REST path and the publishable key. Restart development or rebuild for production. Keep privileged keys out of the app.
3. Add records to `public.cribwise_listings` in the Supabase table editor. Enter weekly per-person rent and extra bills in pounds, using zero bills for inclusive rent. Use a commute like `15 min walk`, a move month like `Sep 2027`, and direct HTTPS URLs for the listing and its authorised photo. Use the source names in the migration. Leave `published` off until the listing is ready for public display.
4. Publish at least two homes. Higher priority appears first. Refresh the homepage and check the first pair against Houses and **See the breakdown**. Updates are read on each new page request. The feed is limited to the first result page returned by Supabase.

Without either setting the app runs with sample data. With a configured project, Houses reports empty or unavailable results separately. The homepage labels its example comparison whenever fewer than two listings are available.

For deployment, use a Next.js server with Node 22 or newer. Run `npm ci` at the repository root, then `npm run build` and `npm start`. For a Vercel Git import choose `apps/web` as the project root and enable access to workspace files outside that directory. Set the public variables before the deployment build.

## Comparison assistant

On `/compare`, the local preview ranks homes using the listed rent and bills. A weekly limit applies to the assistant only. The complete shortlist and charts stay visible. Deposits are separate, and unknown deposits remain unknown. Suggested questions work without a key or sign-in.

For optional free-text questions, configure the public Supabase settings and set `OPENAI_API_KEY` in the server environment (never use a public prefix). Restart the server. Signed-in users can submit a question of up to 300 characters. The server verifies the Supabase session, then sends only the question and classification instructions to the OpenAI Responses API with storage disabled. The model selects a comparison topic and optional weekly ceiling. The browser calculates all prices and rankings. Check the chosen topic and ceiling against the question.

The default limits are eight provider attempts per account and 120 across the application per rolling minute. Daily and monthly cost reservations also apply. Configure a shared Redis ledger for multi-instance or serverless hosting before enabling paid questions. Review [AI configuration and budget controls](docs/architecture/ai-infrastructure.md) and [data handling](docs/security/ai-data-handling.md). Test with a signed-in account and a question such as “Which home has the lowest deposit with a weekly limit of £145?”.

## Community

Apply [012_community.sql](infra/migrations/012_community.sql) after the preceding migrations. With Supabase configured, `/community` reads public discussions and supports signed-in contributions and private group rooms. Use `/community?sample=1` for the isolated demo. See [Community architecture](docs/architecture/community.md) for permissions, deployment, moderation and tests.

For local feeds and housing topics, apply [013_community_spaces.sql](infra/migrations/013_community_spaces.sql) after 012. Browse `/community/discover` and manage private follows at `/community/following`. The unconfigured app provides a read-only directory preview.

## Staging checks

The normal test suite excludes live tests and blocks unexpected network requests. Export the
`KW_LIVE_*` variables from `apps/web/.env.example` into the shell for the live commands.
These commands ignore app credentials and do not load `.env.local`.

- `npm run test:live-auth` requires the staging URL, publishable key, email and password.
  Use a dedicated disposable account. This sends a recovery email and requests deletion
  before cancelling it. If interrupted, check for a pending request immediately.
- `npm run test:live-property` requires the staging URL and publishable key. The Passport
  check skips unless the email, password and `KW_LIVE_PROPERTY_ID` are set. Choose a
  property visible to the account with property features enabled.
- `npm run test:live-storage` verifies that the primary disposable account can upload,
  download and delete a synthetic private community image. Anonymous upload/read denial
  is always checked. Set `KW_LIVE_TEST_SECOND_EMAIL` and
  `KW_LIVE_TEST_SECOND_PASSWORD` to an unrelated disposable staging account to verify
  cross-account read denial.

For GitHub Actions, configure the staging URL, publishable key, primary account and
property values, plus optional second-account credentials, as repository secrets. Set
`KW_LIVE_TESTS_ENABLED=true` to run the staging job on pushes to main.

## Account deletion

Apply migrations through `032_deletion_grace_period.sql` before deploying the profile UI
or running the worker. Requests become eligible 24 hours after the latest confirmation.
Cancellation succeeds only while the request is pending. Review outstanding requests
before enabling processing, including older requests that are already eligible. Deleting an
owner also deletes their groups and shared comparisons.

With pg_cron enabled, run [the scheduling SQL](infra/workers/schedule-account-deletions.sql)
once as a database administrator able to assume `service_role`. It processes up to ten
accounts hourly at minute 17. Check `cron.job_run_details` for failures. Stop future runs
with `select cron.unschedule('cribwise-account-deletions');`. For a manual batch use
`npm run process:account-deletions -- 10` with a server-only `SUPABASE_DB_URL`.
Both paths permanently delete eligible accounts.

Contributor document cleanup requires the separate worker in
[`scripts/process-contributor-document-cleanup.mjs`](scripts/process-contributor-document-cleanup.mjs).
Provision its database login for `kw_contributor_cleanup_worker` and give it the
project's server-only Storage service key; never put either credential in Next.js
settings. Set `KRIBWISE_CONTRIBUTOR_CLEANUP_DB_URL` to a TLS-verified PostgreSQL
URL (`sslmode=verify-full`), and set `KRIBWISE_CONTRIBUTOR_STORAGE_URL` and
`KRIBWISE_CONTRIBUTOR_STORAGE_KEY` for the worker. Run
`npm run process:contributor-document-cleanup -- 4` on a schedule. Do not
enable document uploads until the worker has been provisioned and validated against
the target Storage project.

## Housing profiles and preferences

Migrations [`033_housing_profiles.sql`](infra/migrations/033_housing_profiles.sql)
and [`034_adaptive_housing_preferences.sql`](infra/migrations/034_adaptive_housing_preferences.sql)
add private, versioned housing profiles for individual renters, couples, families,
students, professionals, shared households, or custom templates. Profiles support
optional areas and budgets, typed hard constraints, and weighted preferences with
explicit/inferred provenance, private destination schedules and financial limits.
Activity suggestions are opt-in and require confirmation. Missing housing facts remain
unknown; they are never treated as confirmed matches. Guest profiles are temporary to
the current tab.

See the [housing profile contract and evaluator](docs/architecture/housing-profiles.md)
for row security, update semantics, validation rules, and tests.

The [advanced comparison decision engine](docs/architecture/comparison-decision.md)
documents evidence adapters, versioned normalisation, suitability scoring,
evidence coverage, verification questions, and Pareto trade-offs.

## Commercial infrastructure

Apply [`044_commercial_infrastructure.sql`](infra/migrations/044_commercial_infrastructure.sql)
after the preceding migrations, then run `npm run generate:db-types`. The migration
keeps commerce records in a private schema, exposes only the active product catalogue
and owner-authorised purchase status, and provides capability checks and atomic usage
reservation/consumption/release RPCs. Existing free features are not gated by this
foundation.

Configure products, prices, capabilities, usage policies, organisation membership, and
promotional grants through the migration's `configure_cribwise_*`,
`set_cribwise_organization_member`, and `grant_cribwise_promotion` functions using a
trusted database-admin connection. Create matching Stripe **test-mode** prices first;
the checkout route verifies amount, currency, interval, and active state against Stripe.
Sold product capabilities and Stripe price terms are immutable; use a new product or
Stripe price ID when changing entitlements or price terms.
Checkout and subscription retrieval use the provider-independent
[payment adapter interface](apps/web/lib/server/commerce/payment-provider.ts), with Stripe
as the initial implementation.

Set these server-only variables in the web deployment:

- `COMMERCE_BASE_URL`: the exact application origin used for checkout return URLs.
- `STRIPE_SECRET_KEY`: a Stripe test secret (`sk_test_…`); live keys are rejected.
- `STRIPE_WEBHOOK_SECRET`: the signing secret for the deployed webhook endpoint.
- `SUPABASE_SERVICE_ROLE_KEY`: required by the webhook receiver and must never be
  exposed to browser code.

Register `POST /api/commerce/webhook` in Stripe for Checkout Session completion,
asynchronous payment outcomes, subscription changes, and charge refunds. The success
return page only reads the authenticated purchase status; only a verified webhook can
activate entitlements. Test signature rejection, replay, delayed events, refunds,
organisation membership changes, and concurrent usage reservations before enabling
live payment processing. The adapter intentionally supports test mode only.

## Employer and relocation foundation

Apply migrations [`045_business_tenant_foundation.sql`](infra/migrations/045_business_tenant_foundation.sql)
through [`050_business_sponsored_entitlements.sql`](infra/migrations/050_business_sponsored_entitlements.sql)
after the commercial infrastructure migration. The foundation extends existing authenticated
organisation membership with owner, manager, coordinator and participant roles. It also adds
tenant-isolated organisation profiles, workplaces, shifts, relocation programmes, expiring
invitations and organisation sponsorship grants.

Employer administration is available only through narrowly granted RPCs. Direct business-table
access remains denied to clients. Sponsored entitlements do not expose employee preferences,
finances, conversations, documents or housing intelligence.
