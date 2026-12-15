# Cribwise web

Cribwise is the student housing app by Evolvaer. It includes fictional sample comparisons and a browser-local flow for creating your own.

Run with Node.js 22 or newer.

```sh
npm ci
npm run dev
```

Open [the local sample comparison](http://localhost:3000/c/demo). The home page and walkthrough are at `/` and `/how-it-works`. The appearance control offers System, Light and Dark.

Use `/create` to enter two places and `/my-comparisons` to reopen drafts. On the creation form, paste a public listing URL and choose **Extract details** to fill details that the page exposes, such as its name, area, weekly rent, bills, room type, and contract length. Check and edit the extracted facts before saving. Starting prices and ambiguous rent figures remain blank. Drafts stay in the current browser and are not published through the public comparison route or API.

Open a draft and choose **Edit comparison** to correct its details or retry extraction from a listing link. Saving updates that draft in place.

Drafts can include up to eight listing photos per place. You can remove extracted photos or add photo links manually. A draft also calculates rent across the full contract where both weekly rent and contract length are known. You can save a private choice and an optional reason, then update or clear it later.

The saved comparison page has a cost planner for optional weekly bills estimates. It calculates rent plus entered bills for each contract and shows deposits separately. The estimates are temporary and are not saved with the draft.

You can also add a shared journey destination and a travel time and mode for each place. The summary compares times when both places use the same travel mode.

Each place has a user review checkbox. Changing its details, photos or shared journey destination clears that review marker so the updated information can be checked again. This marker records the user's own review, not independent verification by Cribwise.

`npm run typecheck` validates TypeScript and `npm run build` builds the production application. The workspace shares public comparison types and design tokens between packages.

## Private groups

The group UI lives at `/groups`. It requires a Supabase project before account creation, invitations, or shared group comparisons can operate.

1. Create a Supabase project for Cribwise and enable email authentication.
2. Apply [the private groups migration](infra/migrations/001_private_groups.sql) to that project.
3. Copy `apps/web/.env.example` to `apps/web/.env.local`, then set the project URL and publishable key. The publishable key is intended for browser use. Keep secret or service-role keys out of this file.
4. Restart the web server.

Group comparisons are stored in a separate table guarded by membership-based row-level security. They are not served by the public comparison route or public API. Group invitations are single use and expire after seven days. Owners can remove members, which revokes their database access to group comparisons.

Once connected, a signed-in member can add a new comparison or choose a browser-saved draft to share with a group. Sharing copies the place facts, photos and notes into that group's private table. It does not share the user's saved decision. The creator can remove a shared comparison from the group. The browser draft remains separate.

## Account pages

Visit `/login` or `/signup`. Both use the same Supabase project as private groups. Set the two public variables in `apps/web/.env.local` and restart or rebuild the web app. Without them the forms show a preview with submission disabled.

For social sign-in, enable Google, Apple and Facebook in the Supabase project and configure each provider with the callback URL shown there. Keep provider secrets in the provider configuration. Add the app’s return URLs for `/onboarding`, `/groups?private=1` and `/groups?invite=…` on each supported origin to the project's redirect allow list. Test each provider with a regular visit and a single-use invitation. Both routes use the same provider flow for returning and new users.

## Onboarding

New signups without an invitation return to `/onboarding`. Invitation links keep the existing group acceptance flow. The Preferences link reopens setup. Area choices, the weekly limit, display name, year and visibility defaults are local to this browser. The demo group and community use those settings without publishing them. Creating and joining real groups requires a signed-in Supabase session.
