# KW-D04 · Backlog reconciliation and traceability

Use these as changes to existing acceptance criteria and sequencing. The twelve rows are views of overlapping work, not twelve new tickets. D02 §6 and D04 establish workstream ranges. Exact IDs below come from the Community, Living and partner architecture notes or SQL comments. Contract versions kw1601.1 and kw1607.1 do not by themselves prove individual task completion. Where only a range is known, confirm its ticket owner before assigning work. Paths prefixed with app/ mean apps/web/app/. Numbers in the evidence column are migration prefixes in infra/migrations.

| Required capability | PRD and existing work | Reusable evidence | Remaining first-public delta |
| --- | --- | --- | --- |
| Persistent local community feed | PRD-23, 25 · S5 KW-801, KW-802, KW-806–808 | 012–016, app/community/page.tsx chooses PersistentFeed or sample, persistent-feed.tsx and space-directory.tsx | Verify actual area coverage, moderation operations, reload and empty/offline states. Isolate automatic sample fallback from the public feed. |
| Supported price monitoring | PRD-47 with 04, 06, 16 · S10 KW-1601–1618 | 041 capture_listing_change and capture_offer_change, packages/contracts/proactive-event.ts, infra/workers/proactive-intelligence.mjs | Verify licensed refresh source and property/offer mapping. Expose opt-in on eligible listings. No web call to create_cribwise_monitor_subscription found in the search. |
| Availability alerts | PRD-47 · same S10 range and subscription | 041 provenance, validity and availability branches, 043 preferences, app/notifications/notification-centre.tsx | Prove explicit source states and expiry. Offer logic uses price, source and validity. Require evidence beyond a price change before asserting availability. |
| Followed locations and area updates | PRD-23, 36, 47 · S5 KW-802, KW-810, S10 KW-1601–1618 | 013 spaces and subscriptions, 018 notifications, /community/following and space-directory.tsx | Verify new local thread reaches opted-in followers, unfollow removes future deliveries and location is never inferred from a residence. |
| Housing Q&A | PRD-23, 25 · S5 KW-801, KW-806–808, KW-810 | app/community/timeline.tsx, composer.tsx, packages/client/community.ts Unanswered and helpful operations | Exercise signed-in question, reply, report, appeal and removal across sessions. Keep sample questions separate. |
| Household collaboration | PRD-40, 43 · S9 KW-1401–1416 | 001, 004, 029, 036 group shortlists and discussions, app/groups/groups-client.tsx invites and revocation | Test shared preview, durable shortlist and revocation. Keep group and residence membership independent. |
| Private My Home | D02 Living addendum with PRD-02, 58 · KW-2101–2103, KW-2116–2117, sprint unresolved | 071, 076, 080, packages/contracts/living.ts, app/my-home/page.tsx and workspace.tsx | Elevate gated entry to primary navigation. Confirm create, switch, close, export and deletion boundaries. |
| Personal expense tracking | Living addendum with PRD-16–17, 22 · KW-2104, KW-2116–2117, sprint unresolved | 072 series, expenses, allocations and contributions, app/my-home/expenses.tsx | Prove personal-only storage and history across invitations. Owner-only single-person workspace is the proposed minimum. Household allocations cannot substitute for a member's private ledger. |
| Tenancy reminders | Living addendum with PRD-47 · KW-2108 and S10 KW-1601–1618 | 074 update_cribwise_tenancy and list_cribwise_monitor_alerts, app/notifications | Verify owner-only calculation on open, correct timezone, date edits, preferences and read state. Explain the existing Cost changes setting. |
| Curated local offers | PRD-50 · S11 KW-2001–2005, KW-2010–2011 | 067–070, app/partners/services.tsx PartnerServices and PartnerPrivacy | Existing eligibility uses housing/moving context. Add reviewed area coverage or one expressly approved pilot-area collection. Verify expiry, suspension, consent and ranking independence. |
| Contributor impact profiles | PRD-28, 25 · S5 KW-809, KW-810 | 017 private reliability, 018 helpful_reactions, usefulness_reports and contribution_impact, packages/client/community.ts impact() | No dedicated web impact view evidenced. Show only reconciled counts to the contributor. Review withdrawals and exclusions. Keep private reliability separate. |
| Shared notification infrastructure | PRD-47, 58, 62 · S10 KW-1601–1618, S5 KW-810, KW-2108 | 018 community notifications, 041–043 monitor alerts, 074 Living union, app/notifications/page.tsx and notification-centre.tsx | Federate authorised community reads into the existing centre. Verify per-source read state, deduplication, quiet hours and permission changes. No second inbox. |

## Reconciliation across the original 62 rows

The following index preserves D04 assignments. Disposition is a scope recommendation, not implementation status. Sprints identify original ownership even where the release order changes.

| PRD rows | Original sprint and KW references | Proposed disposition |
| --- | --- | --- |
| 01–06 | S1 KW-101–108, KW-301–312 | S1-01 reconciliation and S1-02 validation gates. Reuse 005–008 identity before considering any additive gap. |
| 07–10 | S2 KW-401–420 | Protect existing Discover and sharing boundaries. |
| 11–15 | S3 KW-501–508 | Assisted official lookup and honest missing states. Defer provider expansion. |
| 16–22 | S4 KW-601–612 | Preserve deterministic costs and allocation. No new advanced scenario work. |
| 23–28 | S5 KW-801–810, KW-901–912 | Move specific social and safety outcomes forward. Defer extension of extraction, scoring and fusion. |
| 29–32 | S6 KW-1001–1010 | Reuse evidence links. Defer graph expansion. |
| 33–36 | S7 KW-1101–1114 | Use existing area references. Defer new journey and location data contracts. |
| 37–39 | S8 KW-1201–1212, KW-1301–1314 | Preserve existing decisions. Defer further personalisation. |
| 40–43 | S9 KW-1401–1416 | Bring private collaboration forward. Preserve 41–42 without expanding them. |
| 44–47 | S10 KW-1501–1526, KW-1601–1618 | Preserve deterministic explanations. Prioritise 47. No new AI dependency. |
| 48–50 | S11 KW-1701–1715, KW-2001–2012 | Local curated subset of 50 only. Defer new commercial flows. |
| 51–54 | S12 KW-1801–1818, KW-1901–1918 | No employer or API expansion in the launch allocation. |
| 55–56 | S13 KW-2201–2218 | Pull moderation and operational safety forward. Keep unrestricted administration inaccessible. |
| 57–58 | S14 KW-2401–2424 | Apply release and privacy gates throughout. |
| 59–62 | S15 KW-2301–2315 | Minimum consented measurement, withdrawal and messaging controls. No acquisition experiments required. |

No PRD renumbering in D04 v1. Living retains KW-2101–2118 outside this fifteen-sprint mapping. Retain existing Living features. KW-2105–2106 remain relevant to full PRD-66 and 70. KW-2501–2527 mobile, KW-2601–2614 internationalisation and KW-2701–2715 research infrastructure are existing workstreams. No parallel app, new market or replacement research runner is proposed.

## Proposed D02 v2 extension crosswalk

Add these references to parent rows in D04 on approval. “Unmapped” means the exact sprint or a matching implementation ticket was not evidenced. Related work is a reuse candidate only.

| Extension | Existing ownership and evidence | Remaining boundary |
| --- | --- | --- |
| PRD-63 | PRD-37, S8 KW-1201–1212 / KW-1301–1314, account-session.tsx and housing-profiles.tsx | User-selected mode persistence and dashboard switching unmapped. No inferred residency |
| PRD-64 | PRD-23, 25, S5 KW-801, 802, 806–808, 810 | Combine feed, follows and Q&A above. Verify user blocking separately from staff sanctions |
| PRD-65 | KW-2101–2103, 2116–2117, sprint unmapped | Owner privacy and lifecycle above |
| PRD-66 | KW-2104–2106, PRD-16–17, 22 S4 KW-601–612, 072 and /budget | Distinguish personal budgets from allocated household history |
| PRD-67 | KW-2108, PRD-47 S10 KW-1601–1618, 074 | Bill date edits, cancellation and independent reminder coverage |
| PRD-68 | PRD-47, 62, S10 KW-1601–1618 and S5 KW-810 | Shared centre and optional digest preferences |
| PRD-69 | PRD-47, S10 KW-1601–1618 and S1 KW-301–312 | Both supported change types, history and licence gate |
| PRD-70 | PRD-40–43, S9 KW-1401–1416, 035–039 and app/groups/household-decision-panel.tsx vote and allocation reads | Prove end-to-end chat, lists, ballot version and proposals |
| PRD-71 | PRD-50, S11 KW-2001–2006, 2010–2011, 067–068 | Referral token is not a consumer redemption code. Confirm code scope and withdrawal |
| PRD-72 | PRD-28, S5 KW-809–810, 017–018 | Unique views and subsequent use not established by helpful counters |
| PRD-73 | PRD-61, KW-2113, 2116–2117, 079 | Later. Recheck explicit consent, withdrawal and suppression |
| PRD-74 | PRD-61, KW-2110, 2114, 078 | Later. Compare like periods and historical versions |
| PRD-75 | PRD-28, 49 adjacent only | R2. Points, separate XP and redemption ledger unmapped. Do not reuse reliability or paid entitlement as a balance |
| PRD-76 | PRD-62, S15 KW-2301–2315, 094–096 adjacent | R2. Two-sided qualification and abuse controls unmapped |
| PRD-77 | PRD-62 adjacent | R2. Mission budget reservation and ambassador operations unmapped |
| PRD-78 | PRD-50, S11 KW-2006–2012, 068–070 | R3. Local partner attribution and safe redemption aggregates require validation |
| PRD-79 | PRD-59, 62 S15 KW-2301–2315, 094–096 | Baseline only at launch. Separate paid and unpaid cohorts before later experiments |
| PRD-80 | KW-2110–2115 and S11 KW-2007–2011 adjacent | Later. Forecast calibration and consumer cashback remain separate unresolved work. Commission accounting does not prove cashback |
