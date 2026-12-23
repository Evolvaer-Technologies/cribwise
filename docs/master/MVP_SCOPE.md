# V2 minimum viable public release

**Reduced alternative requiring founder approval.** See [D02 exceptions](strategy-v2/PRODUCT_REQUIREMENTS.md). Until approved, full PRD-63–72 and the basic P0 rows apply in addition to the journeys below.

Proposed England-first responsive web release in Chester, subject to coverage approval. Preserve existing user journeys elsewhere. Keep all three destinations prominent and free at entry. This scope replaces the earlier idea that a Discover-only milestone could serve as the first public V2 release.

| Destination | Minimum real journey | Simplification |
| --- | --- | --- |
| Discover | Existing search, import or manual entry, passport, deterministic costs and Compare. Watch an eligible offer for price and availability independently. | One authorised source, periodic changes, explicit missing states. No open-ended scraping. |
| Community | Persistent area feed, follow and local updates, text questions and replies, reporting, appeal, private impact view and a curated local service | One pilot area, one auditable impact measure, human curation. Empty activity is acceptable. |
| Living | Private My Home, personal manual expenses and tenancy reminders. Reach invite-only collaboration without making the home shared. | Owner-only private path, GBP, simple one-off records, date reminders on opening Alerts. |
| Across all three | One account, in-app Alerts with source-specific controls, household shortlist and discussion, separate permission for publishing and reuse | Existing routes and RPCs, no new outbound channel or mandatory contribution |

**Launch proof.** A tester follows an area, asks a genuine question in the pilot, receives a permitted reply, sees attributable impact on the answering account, compares two homes, receives both supported change types, shares only selected information, records a private expense and sees a due reminder. Verify an approved local service and unchanged ranking. Repeat removals and unauthorised reads with another account. Test data remains isolated from the public feed. A successful walkthrough alone does not replace the [release gates](DEPENDENCY_MATRIX.md).

**Defer further investment** in multi-source monitoring, nationwide moderation, public reputation, algorithmic recommendations for partners, automatic bill ingestion, paid plans, employer acquisition, graph expansion, native distribution and international launch. Existing accessible features and security controls remain intact. Reduce optional scope first. If required journeys cannot pass, defer the public date or seek extra resources.

## S1-01 full baseline · takes precedence over the reduced alternative

**R0, internal only.** Preserve existing routes, fallback paths and guest comparisons. Require PRD-01–06, 55, 57–58 with the [foundation evidence](../planning/NEXT_TASK.md). No new canonical schema while isolated verification remains open.

**R1a, restricted Discover beta.** Require R0 and PRD-07–13, 16–19 and 44. Exercise a supported property, dated evidence and corrections, appropriate EPC and council tax coverage, explicit incomplete bills, comparable deterministic costs, move-in cash and grounded explanations without AI. Fixture-only demonstrations stay internal. Retain all existing access protections.

**R1b, first public release.** Preserve the ten P0 extension rows separately. The strategy crosswalk also identifies twelve user journeys because several rows bundle capabilities. Keep all twelve. Require PRD-23–25, 28, 40, 42–43, 47 and 59 alongside 63–72. Do not substitute the reduced alternative's read-time reminders, simple link or helpful count for the gates below.

| Extension | Smallest passing resident journey |
|---|---|
| PRD-63 | Switch Discover, Community and Living mode without data loss or inferred occupancy. |
| PRD-64 | Persistent moderated local feed, followed locations and updates, housing questions and answers, helpful reactions, blocks and appeals. Support voluntary structured reports, correction, withdrawal and private attachments. |
| PRD-65 | Owner-only My Home with optional selected property and safe closure. |
| PRD-66 | Record private expenses in pence, monthly budgets and summaries. Recurring plans require explicit payment confirmation. |
| PRD-67 | Edit or cancel tenancy and bill reminders with timezone and occurrence tests. |
| PRD-68 | Shared in-app notification centre with preferences, quiet hours, replay safety, read state and revocation. Digest optional. |
| PRD-69 | Supported price history and independent availability alerts. Prove both with one authorised periodic source. Preserve stale and unknown states. |
| PRD-70 | Household collaboration with invitation, shared list, private discussion, checklist, ballots and agreed expense proposals. No transfers. |
| PRD-71 | Curated local offers with area, disclosure, expiry, private code, scoped merchant confirmation and complaints. A claim proves no sale. |
| PRD-72 | Private contributor impact profile with eligible unique viewers, valid helpfulness and actual authorised downstream use. Exclude self, bots, samples and revoked evidence. |

One Chester area, responsive web, in-app delivery, manually reviewed merchant and bounded watch cadence are planning assumptions requiring approval. Require the [matrix](DEPENDENCY_MATRIX.md) and repeat the earlier walkthrough with removal, denial, retries and real authorised pilot inputs. If any gate fails, remain private.

## Remaining engineering forecast

Hours below estimate remaining work once across parent and module references. No timesheets were supplied. Compare with [previous roadmap](strategy-v2/EXECUTION_ROADMAP.md) full P0 plan of 515 hours. Replace that forecast rather than adding its deltas. Low and high are planning scenarios, not confidence bounds.

| Work owner | Low | Plan | High | Basis |
|---|---:|---:|---:|---|
| R0 foundation and access | 32 | 45 | 60 | Existing identity, roles, flags, CI and outstanding verification fixes |
| R1a Passport and official sources | 35 | 50 | 75 | Reuse adapters, one jurisdiction and approved inputs |
| R1a cost, Compare and explanations | 26 | 40 | 55 | Existing calculations, missing evidence and snapshot integration |
| R1b Community | 40 | 50 | 70 | CE direct work only |
| R1b Living | 34 | 43 | 62 | LE direct 46 less 3 reconciliation |
| R1b shared delivery and watches | 34 | 43 | 65 | RI direct 46 less 3 reconciliation |
| R1b curated commerce | 26 | 33 | 50 | LC direct 35 less 2 reconciliation |
| R1b groups and impact | 29 | 40 | 60 | 9 proposal integration, 15 collaboration, 16 reach and actual use |
| R1b navigation and accessibility | 14 | 19 | 30 | 15 shell and explicit mode, 4 RI centre UX |
| R1b operations and launch integration | 12 | 18 | 32 | 6 consent and cohorts, 6 account transitions, 6 incident controls |
| Core | 282 | 381 | 559 | Target 300 |
| QA and release | 50 | 60 | 80 | 12 CE, 10 LE, 8 RI, 8 LC, 22 foundation, browser and recovery |
| Research and reserve | 105 | 105 | 105 | Preserve 65 research and 40 contingency |
| Total | 437 | 546 | 744 | Six-month ceiling 455 |

**Planning gap 91 hours**, including 81 core and 10 verification. Even consuming all contingency leaves 51 hours. At 17.5 hours/week the protected gap is about 5.2 additional weeks. Only the favourable scenario fits. The full ceiling is assumed available going forward. Deduct any already-spent hours separately. The core phase totals are 45 R0, 90 R1a and 246 R1b.

Community's 28 and Living's 25 shared hours are absorbed by the named foundation, delivery, money, groups, impact and navigation owners. They are not additional pools. CE-09 and LE-07 direct hours cover domain adapters only. RI handles common delivery. Revalidate these assumptions after the foundation review. External negotiations, legal review, moderation staffing, merchant support, provider charges and waiting time remain unpriced. Extend the date or approve capacity before committing. R2 automated rewards alone have a separate 114–284 hour estimate, 176 planning. Do not sum it with overlaps in experiments or provider work. Later commercial, API, mobile and market expansion need separate estimates once rights and pilot scope are known.
