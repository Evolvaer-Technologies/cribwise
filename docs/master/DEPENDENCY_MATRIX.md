# V2 dependency matrix · proposed release order

Read with the [backlog](strategy-v2/MASTER_BACKLOG.md). Rows are acceptance gates for existing work. Ordering changes do not renumber sprints. Start provider, partner and moderation decisions in January because external waits can block the entire launch.

| Gate | Requires | Reuse and exit evidence | If unresolved |
| --- | --- | --- | --- |
| Foundation · S1, S14 | Founder scope, S1-01 findings and S1-02 evidence | Inspect existing 001–102, disposable Supabase run, access and flag regression, account deletion, rollback rehearsal | Hold canonical schema work and public release. Do not replay a duplicate identity project. |
| Source rights · S3, S10 | Named owner and target area | Written permission for recurring access, storage, display, comparison, alerting, cadence, retention and attribution. Verify a stable offer key, price and explicit availability evidence | Manual discovery can continue privately. No monitoring promise. |
| Discover and events · S2–4, S10 | Foundation, source rights for real ingestion | Identity, terms, provenance, stale handling and shared job replay demonstrated before enabling watches | Disable ingestion, preserve saved records, hold launch |
| Notification centre · S10 | Foundation, authenticated source contracts | Test preferences, read-state routing, current audience and idempotency against isolated events | Block dependent alert journeys. No substitute marketing messages. |
| Local community · S5, S13 | Foundation, named moderators, areas and publication policy | Persistent text, follow, replies, abuse queue, appeal, withdrawn content and demo separation | Private rehearsal only |
| Community updates and impact · S5 | Local community and notification centre | One eligible reply or area update, revoked access denied, helpful count reconciles | Do not display fabricated activity. Hold release until valid zero and real-event paths work. |
| Private collaboration · S9 | Foundation and reviewed share fields | Invitation, shortlist, discussion and revocation across accounts | Disable unsafe sharing and hold public gate |
| Living · KW-2101–2104, 2108, 2116–2117 | Foundation, deterministic money, notification centre for reminders | Private creation and expenses independent of group access, date privacy, correction, exit, export and deletion tests | Hold affected entry points. Never downgrade to shared records. |
| Local offers · S11 | Selected area, partner approval and disclosure review | Territorial eligibility, genuine current offer, withdrawal and identical organic results | Suppress placements and hold public scope decision |
| Public R1b · S13–15 | Every preceding gate and founder approval | One recorded cross-journey rehearsal, independent security and privacy review, moderation coverage, accessible UI, incident and recovery evidence | Remain private, revise capacity or formally change scope |

**Critical path.** Resolve foundation and rights in parallel, then connect authorised source revisions to the shared alert path, then prove both watch types and reauthorisation in a private pilot. The slower of this path, Living isolation, moderation readiness and local offer approval determines the date.

**Avoid cycles.** Use synthetic internal events to validate the inbox before sources are active. A follow can exist without publication consent. Impact requires eligible actions but an empty real feed is valid. A home can exist without a canonical property or group. An offer uses explicit area selection without reading a home. No advanced AI, payment or graph dependency is necessary.

**Full-draft additions.** Gate PRD-63 on session isolation, PRD-24 and 64 on publication controls and user blocking, PRD-66–67 on private recurrence and date tests, PRD-70 on versioned votes and agreed allocations, PRD-71 on code validity and PRD-72 on a privacy-reviewed audit design. These are required before R1b unless explicitly amended. R1a is restricted Discover only. PRD-73–80 and incentive infrastructure are outside this critical path.

## S1-01 reconciliation · controlling gates for full P0

The preceding simplified journeys are insufficient alone. Use [D04 v2](Kribwise_MASTER_BACKLOG_v2.0.md) with [all parent edges](TASK_TRACEABILITY.md), [status](IMPLEMENTATION_STATUS.md) and [scope](MVP_SCOPE.md). Arrows below mean prerequisite before consumer. Delivery order can differ from legacy sprint numbering.

| Gate | Predecessors | Deliverable and blocking evidence |
|---|---|---|
| A · R0 | S1-01 → S1-02 closeout | PRD-01–06, 55, 57–58. Confirm identity, source permissions, restricted admin, flags and restore. Exact-revision disposable Supabase evidence outstanding. |
| B · external approvals | Begin alongside A | Provider review for EPC, council band and charges, tariffs and recurring listing checks separately. Confirm pilot area, moderator and appeal staffing, verified merchant and fulfilment terms. No one approval grants the others. |
| C · R1a | A + applicable B | PRD-07–13, 16–19, 44. Validate Passport against 005–010, licensed or explicitly approved assisted sources, comparison and fallback with unknowns. No live provider enabled by a fixture. |
| D · delivery | A → RI-02 → RI-03 and RI-04 → RI-10 | PRD-68. One durable event contract, job runner, preferences, inbox and read routing. Prove dedupe, expiry, lease recovery, suppression and revocation. |
| E · monitored offer | B rights + C identity + D | RI-06 → RI-07, PRD-47/69. One approved stable offer, comparable baseline, explicit availability and timestamps. Failures mark stale. |
| F · Community | A + B staffing → CE-02 → CE-03–08. D before CE-09 | PRD-23–25/64. Publish only after moderation, appeal, blocking, consent, media boundaries and sample isolation. RI-08 handles delivery. CE-10 plus authorised consumption evidence → PRD-28/72. CE-11 validates. |
| G · Living and groups | A + C money → LE-02–06. D before LE-07. Group membership before LE-08 | PRD-40/42/43, 65–67/70. RI-05 owns occurrences. LE-07 owns domain cancellation. Isolate household shares, votes and proposals from private history. LE-09–11 cover integration, lifecycle and regression. |
| H · offers | B merchant + A → LC-02/03 → LC-04–06 → LC-07/08 → LC-09 | PRD-71. D before outbox integration. Recheck merchant access, stock and expiry atomically. No commission dependency. RI-09 requires separate marketing consent for sends. |
| I · R1b | A–H + PRD-59/63 + RI-13 | Account-mode isolation, consent, accessible cross-journey rehearsal, capacity, support, restore and founder sign-off. Failure holds public release. |
| Later | Validated source contracts and separate approvals | CE-12–15 advanced paths, LE-12–14, RG-03–13, RI-12 and LC-10–13 follow their report dependencies. RG-02 is an optional funded manual pilot. RI-11 needs channel approval. Never hold essentials behind rewards. |

### Cycle and release-order review

The explicit numeric D04 parent dependencies for 01–62 point backwards. No literal cycle was found. Pending 63–80 rows and implicit integrations make this an incomplete graph. The following cuts avoid circular implementation dependencies.

- PRD-47 formerly waited on R2 PRD-30. Use a source-version event from 041 for basic monitoring. PRD-68 supplies transport independently of 47. RI-02 accepts test producers in isolation. CE-09 and LE-07 consume this contract without owning it.
- PRD-28 formerly waited on 27 → 26. Basic impact uses genuine eligible activity. Bring the PRD-72 actual-use part of CE-15 forward. Require an authorised evidence inclusion receipt from a comparison or Passport. A view or retrieval cannot substitute. If no safe inclusion path exists, hold release. Keep credibility inference and missions later.
- PRD-25 safety applies to existing media now despite CE-12 expansion being R2. Bring PRD-56 moderation and job recovery controls forward. Never publish insecure media.
- PRD-43 basic discussion and checklist use 40/42. PRD-70 draws exact arithmetic and proposed shares from 22/41 without waiting for combined affordability. Membership never follows automatically from residence. PRD-63 uses explicit profile choice without waiting for adaptive inference.
- LC-05 links from Living by selected area. LE-09 consumes an optional link independent of commerce publication. LC-08 emits events without waiting for RI-09 marketing. RG-07 must not depend on LC-12 for internal benefits.

### Migration risks and recovery

Preserve 001–102 in order. Validate generated types and effective grants on the exact schema. Review security-definer functions, revoked defaults, storage and new role scripts after 098. Avoid a second identity database, shadow inbox or shared personal ledger. The 074 override of 043 RPCs requires read-parity and dedupe before changing delivery. Never reinterpret 068 referral codes as stock reservations. For later approved changes use additive contracts, test old-client reads, pause new producers, drain leases safely, preserve obligations, restore compatible builds and rehearse isolated recovery. No rollback or migration executed here.
