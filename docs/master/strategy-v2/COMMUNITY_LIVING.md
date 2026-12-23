# Community and Living · First-public specification

Status is proposed. The [traceability table](MASTER_BACKLOG.md) owns the links to PRD, sprint, KW and code. The following journeys specify observable acceptance. They do not create additional implementation tickets.

## User journeys and functional acceptance

### Community · persistent local feed

A visitor chooses a supported locality and sees published, eligible posts ordered by publication time with stable pagination. A signed-in contributor chooses an audience, previews it, publishes permitted text and later corrects it. A moderator can quarantine an entry, provide a reason and route an appeal to a separate reviewer.

**Accept when** another authorised session can reload the same post, pagination does not duplicate a new item, and a removed item disappears from feeds, links and notifications. Empty, unavailable and explicitly labelled sample states must differ. With Supabase settings missing, the public experience must not portray the existing CommunityFeed fallback as genuine content. Never backfill empty areas with fixture accounts.

### Community · housing questions and replies

Choose an area, ask a question and open its thread. A different eligible account replies. The author can find the reply in Alerts. A reader can mark it helpful or report it. Text answers carry contributor provenance and date. Unanswered is a filter. No promise of expert verification.

**Accept when** the question survives logout, a reply removes it from the unanswered set, a duplicate submit cannot inflate totals, and reporting is available without exposing the reporter. Test revoked group access, rate limits, harassment, attempted disclosure of a precise private address and a successful correction and appeal. Restrict unsafe attachment paths independently.

### Community · followed locations and area updates

Choose a geographic space, follow it and separately choose updates. The Following view collects eligible local discussions. A newly published local question or dated moderator update is sufficient. Users can mute, unfollow and change their chosen locality without entering a street address.

**Accept when** reload preserves the subscription, an opted-in follower sees one eligible update and an unrelated account sees none in its inbox. Muting stops further alerts while retaining the follow. Unfollowing removes the feed association. A stale notification must not reveal withdrawn content. Do not infer home, presence or workplace from a follow.

### Community · contributor impact

Open a private My contributions panel from the existing account. Begin with distinct eligible helpful actions on the contributor's own published answers. Show the definition, period or lifetime, update time and any recalculation delay. Count an active eligible actor and entry pair once, exclude self-actions, test accounts and private threads. Display zero only after a successful query.

**Accept when** a reviewer can trace an aggregate to eligible action records without exposing voter identities to the contributor. Repeated clicks, retries, undo, moderation, deletion and re-publication reconcile to the current allowed count. Suppress inference-prone breakdowns. Show unavailable if lineage cannot be established. No public reliability score, sponsored boost, claimed households helped or invented savings. Defer accepted-observation counts until independently auditable.

### Household collaboration

A signed-in user creates a private group and previews a shortlist or comparison before sharing. Exclude private notes, images, precise journeys, budgets and workplace details by default. A second account accepts an expiring invite, adds a comment and can leave. The owner can remove a member.

**Accept when** concurrent redemption allows only the permitted use, authorised members can reopen shared choices, and revocation denies future reads, writes and alert previews. Verify that neither membership nor a shared listing grants access to My Home or a personal ledger. State that previously exported material cannot be remotely recalled. Do not confuse the example group with an actual invitation.

### Living · private My Home

Open Living, sign in, create a named residence manually or confirm a published listing reference. Enter actual dates voluntarily. Edit dates, export or close the workspace, with a separate confirmation for deletion. A published listing is optional. Do not transfer advertised rent into agreed rent without confirmation.

**Accept when** owner access survives a new session and a different account, moderator, employer, partner and group member cannot discover occupancy. A residence produces no public property change, community post, analytics address or intelligence observation. On switching accounts, stale requests and caches must not render the first home. Review owner deletion and member departure separately.

### Living · personal expenses

Create a one-off expense in a private, single-person workspace. Enter category, relevant period or due date, actual amount and currency. Display the monthly recorded total, with correction and deletion where permitted. UK launch uses GBP integer pence. Do not convert missing amounts to zero, double-count allocations, mix recoverable deposits with recurring costs or initiate transfers.

**Accept when** £12.34 plus £0.66 gives £13.00, retrying a save does not double count, a correction updates only its target period and incomplete totals are labelled. Verify no cross-account read via list, export, invitation or contribution views. An existing shared home owner may see the shared ledger. Do not call an assigned household item personal. Restrict the private path to a non-shareable owner workspace unless item-level isolation is proven. Keep existing shared workflows and historical rights intact.

### Living · tenancy reminders

An owner records start, end or renewal and reviews an in-app reminder at the next eligible inbox opening. Use the existing Cost changes category, clearly explained, and configured timezone. Keep the existing 30-day advance horizon and seven-day follow-up window. Do not promise background delivery. Allow marking read and changing preferences.

**Accept when** boundary-day, daylight-saving, rescheduling, missing date and closed residence cases work. A member without rights sees no tenancy date. Editing or deleting the date suppresses obsolete reminders. Read state survives refresh. No private detail enters lock screens, email, public event payloads or marketing.

### Discover · price monitoring

On a supported offer show the source, what is monitored, observation time, cadence, freshness and pause/stop controls. The user chooses price alerts. Establish the first authorised observation as a baseline. Compare only identical offer scope, currency, charging period and basis. A period or bills change is a terms change requiring review.

**Accept when** an authorised comparable change from £150 to £145 per week shows the £5 decrease with old and new dates. Replay, initial load, stale revision and another unit generate no duplicate or false drop. Provider failure preserves the last observation as stale. Unsupported links remain manual only. No arbitrary URL scheduling.

### Discover · availability

The same watch can select availability independently. Preserve source-reported, confirmed, stale and unknown states. Show a material transition only when backed by current eligible evidence, with last checked time. A price observation alone cannot prove that a unit is available.

**Accept when** a fresh explicit status generates one correctly qualified alert and a timeout, missing page, expired record or withdrawn licence cannot imply let, removed or available. Pausing or losing access suppresses future delivery. Test re-listing against a new offer ID. Never describe periodic observations as live inventory.

### Cross-product · curated local offers

At the user's chosen pilot area or moving context show a separately labelled service with provider, applicable area, validity, terms, commercial relationship and destination. A manually reviewed area collection is sufficient. No automated personalisation or referral tracking is required. Use only supported service categories.

**Accept when** at least one genuine approved offer is applicable in the launch area at release. Exclude wrong territory, expired, suspended and withdrawn records, including cached placements. In their absence display an empty state. Verify identical organic rankings before and after adding a placement. No sharing of expenses, residence or group details. Require separate explicit consent for any attribution. No regulated offers.

### Cross-product · shared notifications

Open one Alerts centre to manage watches, community updates and reminders. Filter by source, read an item, open its permitted destination, mute or stop future updates. Default optional outreach off. An area follow is distinct from marketing permission.

**Accept when** one logical event yields at most one visible item per recipient across retries, community and Living reads cannot collide, and a stale link rechecks authorisation. Test quiet hours, timezone, permission changes between enqueue and delivery, revoked consent, backlog recovery and one failed source. Show incomplete results when a source fails. Never report an empty inbox from an incomplete read.

## Logical data and permission boundaries

| Entity and existing anchor | Minimum relationships and invariants |
| --- | --- |
| Account and group · 001, 003, 004, 029, 036 | Authenticated account, current role, group, invitation validity and shared snapshot. A group is independent of a residence. |
| Area and discussion · 012–016 | kw_community.spaces, subscriptions and entries. Link author, audience, parent, moderation state and revision. Public alias does not remove internal accountability. |
| Reuse permission · 016, 019–024 | Separate publication from purpose-specific intelligence consent. Retain origin, timestamp, evidence scope, expiry and withdrawal lineage. Suppress affected projections when rights lapse. |
| Impact · 017–018 | Actor and entry reaction records support a contributor projection. Validate against current eligible records before display. Keep anti-abuse audit restricted. |
| Watch · 041–043 | cribwise_monitoring.subscriptions, events and alerts. Bind recipient, source revision, stable target, categories, validity, current scope and read state. Check policy before every use. |
| Notification view · 018, 043, 074 | Reference source and local identifier, recipient, kind, read state and allowed destination. Merge on authorised read. Never assume a common ID implies shared access. |
| Residence · 071, 076, 080 | cribwise_living.homes, members and invites. Owner, optional listing, dates, active membership and lifecycle. Private even after closure. |
| Expense · 072 | Series, occurrences, allocations and contributions are distinct. A personal occurrence cannot be inherited by a newly invited member. Preserve actual versus estimate and audit corrections. |
| Reminder · 074 | Derive from authorised current dates with a stable occurrence key. Invalidate on changes. No separate public calendar. |
| Offer · 067–070 | cribwise_partners.partners and offers plus reviewed service-area association, expiry and disclosure. Area association is a proposed gap. Housing and moving contexts alone do not establish coverage. |

All privileged operations require server-side checks and RLS. Reject untrusted identifiers, stale membership and mismatched owners. Use least privilege for workers and staff. Keep logs free of personal text, tokens, addresses and monetary details. No research reuse by default. If separately approved, reuse the governed opt-in and withdrawal mechanisms of 079. Avoid new personal identifiers.

## Release evidence

Use isolated synthetic accounts for owner, member, removed member, outsider and moderator plus signed-out and demo sessions. Run negative RPC and policy tests, concurrency and retry checks, browser journeys, keyboard and screen reader review, narrow layouts and both themes. Attach test revision, observed results and unresolved limitations to each parent work package. Validate actual approved source and offer operations separately before launch. Follow the [dependency gates](../DEPENDENCY_MATRIX.md). No example content counts toward launch readiness.

## Additional full R1b acceptance under the D02 v2 draft

The journeys above describe the twelve-outcome minimum. These clauses also apply unless the [corresponding exceptions](PRODUCT_REQUIREMENTS.md) are approved. Full R1b requires recorded evidence for both sets.

- **PRD-63.** Choose a journey on the dashboard, switch it and return on another device. Store only the explicit account preference. Preserve records and access to all three destinations. No status prediction or automatic mode change after a tenancy edit.
- **PRD-24, 25, 64.** Reuse structured-contribution.tsx and 015–016. Label actual cost, estimate and payment amount separately. Require audience preview, correction and withdrawal, private media controls and separate evidence reuse permission. Demonstrate user block and unblock including reply and alert suppression. Staff posting sanctions alone do not prove personal blocking.
- **PRD-66–67.** Record recurring bills and monthly budgets with month history. Anchor short months to the original date. Apply a correction once and recompute affected periods without losing historical actuals. A custom bill reminder respects timezone and cancellation and is visible only to the authorised user. Keep personal budget limits outside group affordability projections.
- **PRD-68–69.** Display a source-timestamped history of comparable price and availability observations since watch creation, including failed checks as distinct gaps. If a digest is enabled, require explicit subscription, delivery-time access checks, quiet hours and tested unsubscribe. Private tenancy details never enter a digest.
- **PRD-42–43, 70.** Use the existing group discussion as basic chat. Exercise shared list and checklist edits, a ballot with fixed version and electorate, explicit abstention and a separate final decision. Propose expense allocations whose pence sum to the total. Require agreement before treating shares as agreed. Revoke access on departure. Zero fund movement.
- **PRD-71.** Display an approved consumer code, validity, terms, partner and eligible territory. Block suspended or expired codes. For single-use claims require an atomic redemption per code and safe retry. An affiliate identifier is never the customer code. Store no tenancy, location history or expense in redemption records.
- **PRD-72.** Record eligible signed-in human reach once per contribution and viewer per defined reporting window, excluding self, suspected automation, demos and ineligible audiences. Separately count actual downstream use only where an authorised output references the contribution and a traceable use event exists. A render, like or generated candidate does not prove downstream use. Store a restricted deduplication key, contribution revision, purpose, timestamp and reversal reference. Require privacy review and retention limits before capture. Reconcile counts after withdrawal. Never expose viewer identities, private destinations or small sensitive breakdowns.
