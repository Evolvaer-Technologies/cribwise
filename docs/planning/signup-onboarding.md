# Signup and onboarding tracker

**SO-6 complete locally · 6 of 6 frontend checkpoints · Staging gates remain open**

These checkpoints organise existing scope under PRD-01, PRD-02 (S1, KW-101–108 and KW-301–312), PRD-37, PRD-40 and LE-02. Keep existing backlog IDs and the separate S1-02 security gate. Update one row per approved step with commit, checks and outstanding issues. Check a box only after its exit criteria pass.

## Starting point

At 7964f55, `apps/web/app/account/account-page.tsx` selects onboarding for signup, private Groups for login and Groups for invitations. `account/account-form.tsx` handles role selection, email confirmation and configured social providers. `auth/return/page.tsx` handles OAuth and recovery. Guest selections do not transfer. `onboarding/setup.tsx` takes everyone through areas, weekly budget, group and privacy before Profile. The optional housing label is on the areas step. `onboarding/preferences.ts` defaults to £130 and accepts £80–£500 per week. Existing step links must keep working.

## Role-specific journeys · SO-1 through SO-5 amendment

See the [professional experience specification and delivery tracker](../specifications/professional-experience.md) for the proposed dashboard, verification, portfolio and enquiry journeys. See the SO-6 results below.

The existing contributor profile RPC selects the signed-in experience. The signup selection alone cannot grant verification or listing authority. The public homepage remains available to guests.

| Recorded role | Welcome | Signed-in homepage | Groups |
| --- | --- | --- | --- |
| Renter or resident | Existing Discover, Community and Living choices | Existing comparison and rental tools | Existing invitations, voting and private rooms |
| Landlord | Verify a listing, explore local discussions or browse listings | Landlord workspace with verification, local questions, listings and notifications | No group actions. Direct visits return home. |
| Property agent | Same professional tools with representation-specific wording | Agent workspace | Same as landlord |

The professional experience uses existing listing and verification services. It does not create a property management system. Missing or malformed role responses show a retry state on role-dependent entry pages. Frontend routing changes do not revoke database memberships or enforce a new server policy. Check membership rules separately before release. A role change approved in another session may require a reload.

## Renter first visit

Create account → verify if required → choose a goal → optional relevant questions → review privacy → open the chosen tool. Keep guest browsing available. One goal starts the journey and users can switch later. Never infer a contributor role from a goal.

| Goal | Ask only what helps | First useful action |
| --- | --- | --- |
| Discover | Up to five areas, budget if known, optional moving window and essentials | Explore homes at /houses |
| Community | Optional area or topic and posting identity | Browse /community without automatically posting or following |
| Living | Offer private setup or skip, with no address required here | Open /my-home when enabled, otherwise explain availability and offer /profile |
| Compare shortcut | Start from a listing or enter manually | Add a home at /create or open an existing comparison when available |
| Groups shortcut | Create or join a private group | Open /groups without automatically joining |

For renters, a valid invitation takes priority and requires explicit acceptance. Preserve recovery links. Returning users should resume their requested internal destination or last chosen experience when available. Offer unfinished setup without forcing it. Use a safe fallback when no destination is known. Preserve existing login behaviour until the routing change is approved.

## Delivery checklist

| Done | Checkpoint | Exit criteria |
| --- | --- | --- |
| [x] | SO-1 · Signup | Simplify mobile layout and copy. Retain role choice, enabled providers, email, password confirmation, terms, guest warning and login switch. Keep the role choice reachable before OAuth. Check validation and unavailable providers. |
| [x] | SO-2 · Verification and return | Show clear waiting, retry and error states. Test immediate signup, email link, OAuth cancellation, invitation, returning login and password reset separately. Reject external redirect targets. |
| [x] | SO-3 · Goal picker | Three primary cards plus Compare and Groups shortcuts. Support keyboard, back and skip. Skip goes to Homes without writing preferences. Preserve old onboarding URLs. |
| [x] | SO-4 · Relevant questions | Reuse area picker, budget controls and group tools. Show only the chosen path. Allow editing and skipping without inventing answers or overwriting saved values. Hide unsupported inputs until persistence is available. |
| [x] | SO-5 · Privacy and handoff | Preview exactly what will be saved. Anonymous posting and private budget by default for new profiles. Preserve prior choices. No automatic sharing, memberships or marketing consent. Test all destinations, save failures and disabled Living. |
| [x] | SO-6 · Regression and sign-off | Run typecheck, web tests and isolated Chromium journeys including 320px, desktop, both themes, keyboard and axe. Check guest, new, returning, invited and switched accounts. Record evidence and separate any staging-only checks. |

## Decisions before implementation

- Recommended first pass keeps the existing contributor role selector. Deferring it requires a verified way to capture landlord and agent disclosures before posting.
- Use a skippable goal picker. Keep advanced housing preferences and optional Kriby voice guidance for later. Professional accounts have their own homepage. No housemate marketplace in this pass.
- Prefer flexible weekly or monthly amounts and an explicit unknown option. Until the data contract supports them, retain validated weekly entry only where applicable. Skipping must bypass budget writes, including the current £130 default. Never treat unknown as zero.
- Keep the guest loss warning until explicit import is safe. Later require preview, account confirmation, duplicate protection and discard controls. Never silently move guest data into an account.

## Integration gates

Separate frontend previews from verified persistence. Gate durable resume, cross-device routing, guest import, expanded budget periods and new preference fields on account-scoped storage and staging tests. Verify email links across browsers, OAuth setup, session changes, invite expiry and revoked membership in an authorised environment. Clear transient private answers on sign-out or account change. Avoid private data in URLs and analytics. Keep the existing flow available for rollback until the replacement passes its checks.

## SO-1 verification

Commit subject `SO-1 Simplify mobile signup and prioritise community role selection`. Web typecheck, 824 Vitest cases and eight targeted Chromium checks passed. Coverage includes the role before configured providers, email-only preview, invite retention, both themes, password visibility and recovery. The initial browser server timed out under sandbox loopback restrictions. The isolated local run passed with loopback access. Provider configuration and live signups remain staging checks. No schema or redirect changes.

## SO-2 verification

Commit subject `SO-2 Improve signup confirmation and keep Apple and Facebook visible`. Apple and Facebook stay visible on signup with a disabled Coming soon state until configured. The inbox view supports email correction, invite-aware login and manual resend after a 60-second UI cooldown. Provider-side limits still apply. Cancelled OAuth returns users to the appropriate local retry link. Existing login, invitation, onboarding and password recovery destinations remain in place.

Web typecheck, 828 Vitest cases and 12 Chromium checks passed. Supabase calls were mocked for confirmation and resend tests. Live email delivery, callback configuration and actual provider authorisation remain staging checks.

## SO-3 verification

Commit subject `SO-3 Add a responsive onboarding welcome and goal picker`. Discover opens the numbered setup. Community, Living, Compare and Groups link directly to existing routes pending SO-4. Disabled Living points to Profile with an explanation. No goal is stored. Skip opens Homes without submitting the profile. Numbered links still work and Back from Areas returns to the picker.

Web typecheck, 830 Vitest cases and seven Chromium checks passed. Reviewed mobile screenshots and removed a duplicate header. Component tests cover both Living states. Browser tests use the disabled Living fixture.

## SO-4 verification

Commit subject `SO-4 Tailor onboarding actions by goal and allow browsing without a budget`. Community, Compare, Groups and enabled Living each offer a single optional question with photo links to supported tools. No answers are persisted by these links. Unknown goals or disabled Living return to the picker. Discover retains area and label editing. New users start with an empty amount. Browsing without saving discards the draft, including area edits. Saving still requires a supported weekly amount. Monthly entry, new move-date fields and persistent goals remain deferred.

Web typecheck, 837 Vitest cases and nine Chromium checks passed. Reviewed Community at 320px in dark mode. Living links were checked in component tests with both flag values. Browser tests used guest fixtures.

## SO-5 verification

Commit subject `SO-5 Preview privacy choices and open Homes after Discover setup`. Review shows the active profile, areas, budget, identity preview and sample-group visibility. Real group sharing remains separate. Discover opens Homes after both existing writes succeed. The other goals retain SO-4 routing. Writes remain separate, so the review reports partial success if preferences save but the housing profile fails.

Web typecheck and 837 Vitest tests passed. Two initial Chromium checks flagged the same light-theme contrast issue. After correcting it, all ten targeted checks passed, including guest reload, edit and cancel, anonymous preview, budget visibility, keyboard access and simulated storage failure. Reviewed mobile screenshots. Live account writes and concurrency remain staging checks.

## Role-specific regression evidence

Commit subject `SO-1–SO-5 Personalise onboarding and home by role and keep Groups renter-only in the UI`. Type checking, 838 web tests and 31 targeted Chromium checks passed. The synthetic Groups smoke covered both professional roles, public posting controls, unavailable role handling, invite redirects and all renter tabs at 320, 390 and 1280 pixels. The Living smoke passed. Reviewed the 375px landlord homepage. No live account, backend authorisation or production verification was performed. See the SO-6 results below.

## SO-6 · Professional frontend completion report

Commit subject `SO-6 Validate account transitions and distinguish expired and denied workspaces`. Inspected main at `8fe34c4`. The existing read-only portfolio already covered both roles, four claim states, missing properties, catalogue retry, search, filtering and Passport links. The existing claim panel handles empty and malformed history separately. Retain those components and responsive tokens. Availability remains unconfirmed without a trusted current offer signal.

### Changes and reuse

- Web app/account/contributor-reader.ts defines the typed reader over the existing Supabase client, contributor profile RPC and validated claim projection. Check the session account before and after the read. Ignore cancelled results. Renter responses omit the dashboard. Account verification remains independent of claim state.
- Web app/account/experience.tsx and role.ts distinguish 401 expiry, 403 denial and service failures on role-dependent entry pages. Reuse the login, public Homes and retry paths. SessionScope remounts on an account change, clearing portfolio filters. No claim details enter persistent browser storage through the reader.
- Web tests/components/contributor-reader.test.ts and tests/groups-smoke.mjs use test-only mocks and synthetic sessions. No fixture branch exists in the production reader. Documentation changes cover this tracker, master/IMPLEMENTATION_STATUS.md, specifications/professional-experience.md and planning/NEXT_TASK.md.

### Evidence

| Local command | Observed result |
| --- | --- |
| `npm run typecheck` | Passed web route generation and TypeScript. |
| `npm test` | 865 passed across 117 files, including mocked new-account signup, all verification states, stale responses, missing claims, portfolio failures and existing renter tests. Node emitted experimental localStorage warnings. |
| From apps/web, `npm run test:e2e -- --grep 'signup\|onboarding\|password recovery\|goal questions\|unknown budget\|privacy previews\|keyboard entry\|page accessibility\|Join free'` | 19 targeted Chromium cases passed. Guest review at 320 and 1280px, both signup themes, invitation controls, keyboard, privacy, save failure, recovery and axe checks. |
| From apps/web, `node tests/groups-smoke.mjs` | Isolated production build and Chromium passed. Synthetic returning accounts, professional onboarding, claims, invite redirects, agent submission, unknown role, 401, 403 and renter Groups at 320, 390 and 1280px. A simulated second tab switched landlord → agent → renter without a reload. The previous filter and verified claim disappeared. |
| `git diff --check` | Passed. |

The isolated server logged catalogue 503s with no live catalogue configured. Browser data was intercepted. This signs off the local web slice only. Full browser regression, native devices, live email and OAuth, real switch and revocation events, concurrent submissions and hosted permissions remain separate checks.

### Deferred dependencies and next step

No database, API, storage, AI or publishing changes. Migrations 002 and 105–106 remain dependencies. The frontend session check cannot authorise a write. Require atomic claim preconditions, replay protection, listing-specific authority, member revocation checks and participant permissions before protected workflows. An external role review can still require a reload. Keep editing, private enquiries and publication disabled. See [Pulse readiness](../specifications/pulse-readiness.md) for media, retention, moderation, AI and distribution requirements.

Next review the housing intention frontend against existing profiles and preferences. Then follow the approved sequence through isolated publishing UI, feed, viewer, Passport, saves and comparison, sharing and monitoring, analytics, responsive consolidation, regression and freeze. No Pulse implementation is included. Rollback restores the prior role reader and generic failure handling without data changes.

## SO-2 follow-up · Resume setup after email verification

The confirmation screen previously linked returning users to ordinary login, which defaults to private Groups. For signup without an invitation, Already verified now links to `/login?mode=onboarding`. Password and configured OAuth login resume `/onboarding` without writing a role. The existing role boundary chooses renter setup or professional welcome. A group invitation takes priority, and ordinary login keeps its previous destination. The mode only selects a fixed internal path.

Renter walkthrough — choose Renter or resident, verify the account, open setup, review areas and weekly budget, optionally skip Groups, then review privacy and continue to Homes. The welcome shortcuts can bypass setup. The guest browser test saved £160 per week and saw it again on review. It does not establish live account persistence or personalised ranking.

Local checks passed — web type checking, 1,026 unit tests, ten selected signup and onboarding Chromium tests, plus setup login at 320px dark and 1280px light. Authentication used mocks. Staging email verification, provider redirects and cross-device continuation remain open. No schema, provider configuration or permission change. Revert the SO-2 follow-up commit to restore the previous login routing.

## SO-6 follow-up · First professional listing

The [landlord welcome](../audits/professional-dashboard/welcome-landlord-320.png) and [agent welcome](../audits/professional-dashboard/welcome-agent-1280.png) offer two independent paths. Review an existing listing through Profile, or open the flag-gated draft preview. A pending review needs no repeat request. Missing history directs users to retry in Profile. The agent copy distinguishes representation from letting a property. Neither route grants publication rights. Drafts clear on refresh.

Web type checking and 1,031 unit tests passed. The local signed-in Chromium smoke suite exercised both roles, checked the new section at 320px dark and 1280px light for overflow, scoped axe violations and notice overlap, and opened the claim review and draft editor. All 28 professional navigation checks passed. Synthetic accounts and example data only. No database changes. Disable the existing listing preview flag to hide drafts or revert this UI commit to restore the previous welcome.

## SO-6 follow-up · Agent representation

[Agent onboarding](../audits/professional-dashboard/welcome-agent-320.png) and dashboard quick actions link to [Agency profile](http://localhost:3000/profile#business-profile). The editor reuses the private business preview. Leaving the profile clears its contents. It does not change the personal display name, verify the agency or associate a listing with a company.

The represented listings shortcut appears only with claim records and leads to the read-only portfolio. Records are scoped to the current account. The current claim contract cannot distinguish privately owned homes from agency-managed inventory or prove a client mandate. Preserve that distinction until the backend supports verified relationships.

Web typecheck and 1,031 unit tests passed. Synthetic Chromium checks covered keyboard entry from onboarding, clearing the preview, the dashboard link with and without claims, scoped accessibility checks and existing landlord and renter flows. The local walkthrough guide passed at 320, 390 and 1280 pixels in both themes. No schema or permission changes. Revert this frontend commit to remove these entry points.
