# Landlord and property agent experience

**Direct publishing and private enquiries approved in principle · Implementation and staging pending**

Give landlords and agents a way to create their own listings. Keep rental search independent. The [master PRD](../master/Kribwise_PRODUCT_REQUIREMENTS_v2.0.md) excludes acting as a letting agent, handling funds, executing tenancy agreements and guaranteeing availability. Direct publication and private enquiries are approved product directions, but are not implemented yet.

## Updated product decisions

These decisions supersede claim-first or deferred-publication proposals elsewhere in this document:

- Authenticated landlords and agents can publish without waiting for verification. A separate identity-verification provider will be selected later. Only provider-verified accounts may receive the role-coloured account badge; an existing listing claim is not proof of identity.
- Support whole properties, individual rooms, and multiple individually priced rooms in one property. Rent is monthly and photos are uploaded directly. Do not invent missing costs or merge uncertain property identities.
- Publishers can enter details manually or describe a listing to Kriby by typing or dictating. Speech is transcribed in the spoken language, not translated. Suggestions must be grounded in the description, editable, and explicitly reviewed before use; they must never overwrite entered details.
- Enquiries are private, in-app conversations. Retain them for 12 months after the last message. When a participant deletes their account, remove their account identity while retaining the other participant's conversation until expiry. Message content may itself identify a person, so removing an account reference alone must not be described as complete anonymisation.
- Publishing, uploads, enquiries, identity badges and their operational safeguards remain unavailable until implemented and validated. No staging deployment or production migration is implied by these decisions.

An experimental preparation preview is available only when `NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED=true` at build time. Professionals can explicitly keep a titled draft, resume it from the dashboard, update it or confirm its removal. Drafts retain listing fields in tab memory only. Unapplied suggestions and speech input are excluded. Reload, sign-out, account changes and professional role changes clear the drafts. No photo uploads, publication or server writes occur. The portfolio uses a separate read-only catalogue lookup for published listing photos, falls back to a building symbol when unavailable, and keeps availability unconfirmed regardless of the advertised move month. It suggests explicitly labelled titles and areas and an unambiguous numeric monthly rent from English text for a single offer; other details and multiple room prices require manual entry. The existing browser speech control uses the browser language and asks for consent because speech may be sent to a browser speech provider. This preview is not the publishing service.

### Professional account settings

Account settings opens /profile for the signed-in professional. Editing the account display name uses existing preferences and preserves the renter profile label. The claim chart reuses the contributor review response and grants no new permissions. The business card at /profile#business-profile is an in-memory preview scoped to the account and role. It clears on leaving the page, never copies verification evidence and is never published. A persistent business profile requires a separate authorised service and explicit visibility settings.

The notification shortcut opens /notifications#delivery-settings. The existing preferences form controls delivery. Opening it changes no subscriptions.

### Pulse Studio management

The Studio overview counts statuses within the property, search and category selection. State buttons narrow the list. The next expiry covers clear, currently published statuses. The next scheduled start excludes blocked and elapsed windows. Times use the browser’s local zone. Review uses the existing seven-day cap, custom end and viewing deadline rules.

Example engagement sums fixed walkthrough values (32 views and four saves per active example). These values are unrelated to the analytics fixtures. Live status engagement remains unavailable pending an authorised aggregate service. Publication flags and server checks remain in place. Enabling the real publishing flag without a configured client shows an unavailable state.

### Professional analytics preview

The preview at /professional-analytics uses deterministic example cohorts for equal-length periods. The enquiry trend compares current and prior counts. Viewing request conversion measures the share of enquiries followed by a linked request, excluding direct requests. It says nothing about confirmed visits or attendance. Suppress comparisons below the cohort threshold and hide conversion if either outcome group is too small.

Choose a property or compare visible event totals across the portfolio. Pulse views are qualified status views. The preview category selector narrows individual Pulse statuses. The live aggregate service has no linked cohort, prior period or per-property breakdown. Keep these indicators unavailable until authorised aggregates exist. Do not read message text, preview viewing records or renter identities for analytics.

### Professional messages preview

With the viewing preview enabled, signed-in professionals can start a local example enquiry from an empty /messages inbox. Refreshing clears it. Each demo property has a single conversation. Search narrows the conversation counts. Unread counts threads with unseen messages, while Needs reply includes any thread whose last message came from the renter. Upcoming viewing includes future pending and confirmed visits. Reading or answering keeps the open conversation visible even when it leaves its queue.

Quick replies append editable text within the 600-character limit. Only Send preview adds a message to the in-memory thread. Live messaging still requires separate participant-specific threads, server-side representation checks, access revocation, delivery and retention controls.

### Professional viewings preview

With the existing viewing preview enabled, /viewings opens the schedule for agents and landlords. Pending and Confirmed count future appointments. Time changes is a subset of Confirmed with an active proposed time. Both parties still use the original confirmed date until a change is accepted. Queue buttons clear date selections and the next appointment shortcut jumps to the earliest confirmed slot in local time. The messages route continues to open conversations.

Only in-memory example properties participate. The perspective selector simulates the other party. There is no live reservation, cross-account delivery or persistence. Live bookings still need server-side representation checks, participant access controls and atomic slot conflict handling.

### Dashboard filters

Search private drafts by title or area. Progress uses the same details and rent checks as Review, excluding temporary photos. A draft can need both checks. Filters stay local and changing one cancels any open discard confirmation.

The separate claim list combines claim status, search and public record presence. Record presence is meaningful only after a successful catalogue lookup. Missing records do not imply a withdrawn listing, a failed claim or a change in availability. No filter grants editing or publishing rights.

### Guided listing preparation

The preparation route offers Type, Details, Rent, Photos and Review. Users can revisit steps or keep an incomplete titled draft. The review shows the current property type and its monthly prices. Missing or invalid prices remain explicit. The review cannot publish or create an enquiry.

Details holds shared amenities and rules for pets and indoor smoking. Rent keeps furnishing, availability date, minimum stay in weeks, refundable deposit and bills separate for each offer. Extra monthly bills are estimates and clearing the bills choice or selecting Included removes the estimate. A blank deposit stays unspecified even when another room has a £0 deposit. These optional fields stay in the in-memory draft and never change public availability.

Review links back to Details, Rent and Photos. The preview checklist checks title, area, description, positive rent for each selected offer, valid optional amounts and durations, and a local cover photo. It allows incomplete drafts. Resuming a draft requires reselecting photos. Checklist completion grants no publishing permission.

In Review, Tenant preview shows a private approximation of the listing using local photos, area, amenities and terms. Selecting a room changes the displayed price and terms. Missing or invalid rents are unavailable. Return to Draft review for validation prompts. This view never opens a public property record, records a property view, sends enquiries or publishes the draft.

The editor previews up to four local JPEG, PNG, WebP or AVIF files of 8 MB each. The first is the cover. Users can change the cover, enlarge or remove photos. The browser decodes images locally and releases preview URLs on removal or unmount. Files are excluded from drafts and must be reselected after leaving the editor. These limits apply only to this frontend preview. Server upload validation and storage permissions remain outstanding.

## What exists today

| Evidence | Reuse and limits |
| --- | --- |
| `apps/web/app/account/experience.tsx`, `professional-home.tsx`, `role.ts` | The recorded contributor role selects the welcome, homepage and navigation. Professional visits to Groups redirect home. This is a UI rule. Existing memberships remain intact. |
| `apps/web/app/profile/profile-overview.tsx`, `contributor-role.tsx` | Account status, staff-reviewed role changes and a verification request using a published listing UUID, HTTPS evidence URL and optional organisation details. Uploads are unavailable. At baseline the form disappeared after account verification. See checkpoint 2 for current behaviour. |
| `infra/migrations/105_contributor_roles.sql`, `106_contributor_document_cleanup.sql` | An account can have multiple listing claims. The profile RPC returns listing ID, claim status and review date. The dashboard validates and counts the list separately from the role parser. The RPC does not supply per-account authority status. Cleanup infrastructure alone cannot enable uploads. |
| `apps/web/lib/server/listings.ts` | Public listings and public verification badges. The verified IDs RPC checks publication, contributor, claim and authority together across accounts. It cannot establish which account controls a listing. |
| `apps/web/app/community/persistent-feed.tsx`, `notifications/notification-centre.tsx`, `listing-message.tsx` | Reuse public discussions and notification patterns. ListingMessage parses a description. No private renter-to-professional enquiry delivery or professional publishing workflow was found in the inspected paths. |

## Journeys and navigation

| Surface | Landlord | Property agent |
| --- | --- | --- |
| Welcome | “Which home do you let?” Find a published listing, review evidence requirements or skip. | “Which listing do you represent?” Find a listing, identify the represented organisation when relevant, review mandate requirements or skip. |
| Home | Show the next action for the user's own claims, then listing previews and local questions. | Show assigned listings, authority awaiting review and actions by listing. No inherited access from an agency name or email domain. |
| Portfolio | “My listings” with a separate row for each unit or offer and its source. | “Represented listings” with an explicit scope per listing. Agency team tools stay deferred. |
| Enquiries, if enabled | Respond only for an authorised listing and an assigned thread. | Respond only within the approved mandate. No automatic access to another agent’s conversations. |
| Profile | Identity, claims, verification history, notifications, privacy and role review. | Same controls with professional affiliation and representation evidence where supported. |

The public homepage and renter journeys stay unchanged. No household votes, shared budgets, roommate tools or Groups for either professional role. Use the recorded role for presentation and server permission checks for every private action. Preserve the existing login, recovery and invitation behaviour for renters.

**Navigation proposal.** Keep Home, public Listings, Community, Alerts and Profile until portfolio access is supported. Then link the professional Listings tab to the portfolio with a separate Browse public listings action. Add Enquiries inside each listing and Alerts only after private delivery is enabled. Keep one account, one header and the existing floating Kriby. No confidential enquiry content enters Kriby.

## Screen flows and acceptance criteria

### A. Dashboard and onboarding

- On mobile, show a short role label, one primary action, a compact verification summary and stacked photo cards. On desktop, use a wide hero and a row of tasks. Use Kribwise tokens, Poppins and Inter, both themes and labelled keyboard controls.
- First visit offers Find a listing, Explore local questions and Skip to home. Skip creates no claim. Users can return to verification from Profile.
- Returning users see the most actionable state first. Show Review request for pending, Review feedback for a rejection with available feedback, and Open listing for an accessible published record. Without a claim, offer Find a listing. With unavailable data, show Retry and keep public browsing available. Never infer zero from a failed request.
- Only show counts derived from complete authorised data. No invented revenue, occupancy, lead statistics, unread badges or sample activity. Never suggest approval because a role was selected.

### B. Verification and listing claims

1. Search eligible published records by supported address or listing reference. Show the unit, offer, source and date so the user can disambiguate. If no match exists, offer retry or the existing support path. Do not create a canonical property or claim an approximate match automatically.
2. Confirm the exact listing. Explain whether evidence should demonstrate ownership or authority to represent it. Retain the UUID internally. Reuse the current evidence form and validation. Do not ask for tenant records, public document links containing private data or unsupported uploads.
3. Preview the submission privately. Submit once to the existing request flow. Keep pending requests read-only and refresh status after submission. On failure retain editable inputs in memory and offer a safe retry. No evidence in local storage, analytics, query strings or notification previews.
4. Show separate status labels for account verification, listing claim and authority. Render missing authority as “Authority unavailable”. A verified account may still have an unverified listing. Verify support for subsequent claims before exposing another submission.
5. Explain rejected or revoked status using authorised feedback only. Offer review or correction where supported. On withdrawal or loss of authority, remove protected actions, clear private views and recheck access on the server.

| Signal | Recognised values | Permitted UI |
| --- | --- | --- |
| Contributor verification | unverified, pending, verified, rejected, revoked | Account progress only |
| Listing claim | pending, verified, rejected, revoked | Claim history for the current account |
| Authority | unverified, verified, revoked, unavailable | Display status only from an account-scoped source. Never derive write access from a badge. |
| Offer availability | Source-provided state and timestamp, or unknown | Keep separate from publication and verification. A failed refresh cannot mark a property unavailable. |

### C. Property management

Start with a read-only claim list. Render one card per claim, with a thumbnail only when authorised, unit and listing reference, current claim state and last review date. A missing public record gets a neutral placeholder without a private address. Keep canonical properties, units, listings and offers distinct. Include loading, empty, partial, offline and revoked states.

Future managed actions require server-returned permissions for that account and listing. Proposed changes to rent, availability, images or descriptions must preserve source, time, consent and revision. Show current and proposed values side by side. Use explicit confirmation, conflict detection and audit history. Store amounts in minor currency units with period, currency and scope. Never overwrite imported evidence or use an edit to boost ranking. Disable publication, withdrawal and direct edits until moderation, licensing, rollback and authority checks exist.

### D. Private enquiries

**Approved direction; implementation pending.** Renter opens an eligible listing, sees the intended recipient and listing, drafts a question and explicitly sends it. No contact details, search history, affordability, group or My Home data are added automatically. Without a permitted recipient, retain the authorised source link where available. Never display a successful delivery without acknowledgement.

- Recipient opens an assigned thread, replies or closes it. Distinguish sending, sent, failed and closed. An idempotent retry must not duplicate a message. No automated marketing, attachment uploads or applicant scoring in the pilot.
- Authorise every read and write against participants, listing scope and current mandate. Reassignment never transfers historical messages automatically. On revocation stop delivery, clear previews and reject stale deep links.
- Provide block, report, abuse limits, moderation escalation, retention and deletion rules before launch. Generic notifications link to an authenticated thread. No message bodies in previews, logs or analytics. Never reuse public Community posts or private household chat as a professional inbox.

## Delivery tracker

These are planning checkpoints within the existing rollout. Reuse the linked requirements. New service scope has no assigned KW identifier.

| Done | Checkpoint | Dependency and exit gate |
| --- | --- | --- |
| [x] | Role-specific entry | [SO-1 through SO-5](../planning/signup-onboarding.md), PRD-01/02. Existing frontend only. |
| [x] | 1. Dashboard and claim summary | Validate the existing profile response, including account-scoped claims. Exercise all roles, empty, malformed, loading, pending, rejected and revoked states. No new backend. |
| [x] | 2. Guided verification | After 1. Reuse PRD-07/09 listing evidence and PRD-55/56 review. Confirm eligible search and repeat-claim rules. Retain existing form if unsupported. |
| [x] | 3. Read-only portfolio | After 1 and authorised listing lookup. Cover multiple offers, duplicate addresses, missing records and account changes. No management controls without permission. |
| [ ] | 4. Managed changes | Blocked. Requires approved product scope, authority and revision contracts, PRD-25 moderation, PRD-55 audit and source rights. |
| [ ] | 5. Private enquiries | Blocked. Requires approved scope and independent participant authorisation. Reuse CE-07 moderation and CE-09 / RI-10 / PRD-68 notifications. Does not require direct property editing. |
| [x] | 6. Local frontend validation | [SO-6 evidence](../planning/signup-onboarding.md#so-6--professional-frontend-completion-report) covers the approved frontend slice. Keep deferred capabilities disabled. Test staging permissions independently before any protected capability launches. |

## Approval and verification

Recommended first cut covers checkpoints 1–3 where existing services permit. Confirm whether Kribwise will eventually accept first-party listings, host private enquiries and support multi-agent organisations. Keep those three decisions independent. Existing renters retain Groups. A separate backend decision is needed for prior group memberships after role changes.

Test at 320, 390 and 1280 pixels in both themes, keyboard-only and with accessibility checks. Include invite links, direct URLs, account switching, stale responses, role changes, cross-account claim IDs, duplicate submissions, revoked authority and unavailable services. Confirm that renter rankings and private household information remain unaffected. For rollback, restore the current role-specific cards and existing verification form without deleting claims or changing membership.

## Checkpoint 1 · Dashboard and claim summary

The home screen reuses the signed-in profile response. The dashboard stores counts only, separated by account, and refreshes after a verification submission. Duplicate listing IDs, invalid records or missing claims produce an unavailable state with retry. The account badge, chart and labelled counts never imply portfolio access. Claim actions open the existing verification section. Checkpoint 2 routes Find a listing to the guided selector. Review feedback, individual listings and authority remain dependent on later checkpoints. External review changes may require a reload.

Local verification included web typecheck, 844 Vitest tests and an isolated Chromium smoke with synthetic accounts. Checked the landlord and agent dashboards at 320, 390 and 1280px, keyboard interaction, axe at 320px dark and 1280px light, and existing renter group tabs. The original static review did not verify live services. No production data, migrations or permission changes were involved.

## Checkpoint 2 · Guided verification

The first-request flow at `/profile#verification-title` uses the published listings read policy from migration 002. It filters up to 1,000 published records locally by name, area or reference and supports exact UUID lookup outside that set. The selector excludes reserved staging IDs, shows source, beds, contract weeks and advertised move month, and requires explicit selection. The catalogue does not supply a separate unit identifier or source capture date. Check the original offer before submitting.

The evidence step accepts HTTPS links without embedded credentials, query strings or fragments. Optional organisation details and evidence stay in component state until submission. Switching listings clears them. The review uses the existing verification RPC with no document attachment. The frontend does not fetch evidence URLs or establish their validity.

Migration 105 resets account verification and can overwrite existing claims on submission. Only unverified professional accounts with a confirmed empty claim list can use the form. The client checks the session and profile again before sending. Existing claims, unavailable history and reviewed accounts remain read-only. The client lock cannot guarantee atomicity across tabs or concurrent account changes. Before enabling subsequent claims or resubmissions, add server-side expected-account and state checks, idempotency and preservation of unrelated verification state. No database changes were made.

Web typecheck and 850 Vitest cases passed. The isolated Chromium smoke exercised synthetic landlord and agent states, ambiguous listings, review before submission, the pending response, a 320px accessibility check and renter regression at three widths. Reviewed a mobile fixture screenshot. Production data, concurrent writes and live verification delivery were not tested.

## Checkpoint 3 · Read-only portfolio

After sign-in, open / as a landlord (My listings) or agent (Represented listings). A valid empty history stays in the existing claim panel. A failed profile read offers retry. Each validated claim keeps its own listing UUID, review status and optional review date in account-scoped memory. The component reads published listings in batches of 40 under a 15-second deadline and renders 12 matches at a time. Search covers name, area, source and reference. Status filtering works even if the catalogue fails. Missing or unsupported records keep their claim without a detail link.

The Passport flag controls internal detail links. Exact published-ID reads avoid the public feed's first 1,000 result limit. With the flag off, cards link to the validated HTTPS source. Migration 002 supplies an advertised move month. Current rental availability remains unconfirmed. A listing claim cannot establish ownership or agency authority. No private contact or evidence is fetched by the portfolio.

See [implementation status](../master/IMPLEMENTATION_STATUS.md) for the changed files and local tests and [Pulse readiness](pulse-readiness.md) for permission gaps, database dependencies and the proposed sequence. Roll back this slice by reverting the frontend and exact-ID lookup together. No data repair is required.
