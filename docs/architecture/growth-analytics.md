# Growth and product analytics

The brief groups requirements by theme. The following mapping assigns one validation boundary to each ticket.

## KW-2301 · Versioned contracts

packages/contracts/growth.ts defines strict V1 fields. The only stored event fields
are a random participant reference, UUID delivery key, version, name and server time.
Input listing UUIDs validate scope and are discarded. Event collection accepts no
user ID, arbitrary dimensions, client timestamp, address, notes, search text, price,
URL or location. Add a new contract for incompatible changes.

## KW-2302 · Collection

apps/web/lib/growth.ts and public.cribwise_growth provide one path for published
listing views, successful saves, comparisons, voluntary outcomes and calculator
link clicks. Reuse the UUID for retries. A repeated delivery is a no-op. Reusing
the key for another event type fails. Requests serialize per account and allow 30
new events per minute. Product actions do not depend on delivery success. Counts
are user interaction signals, never proof of a transaction or a housing decision.

## KW-2303 · Consent and isolation

Apply migrations 094–097 after 093. Keep cribwise_growth outside the exposed schemas.
Enable the production settings row only in the reviewed live database. Build with
NEXT_PUBLIC_GROWTH_ENABLED=true for the consent UI and instrumentation. Both gates
default closed. The browser checks consent before sending context. The database
requires an authenticated non-guest participant and checks publication, distinct
IDs, expected basket size and staging exclusions. No analytics cookies or
cross-device fingerprinting are used. Keep fixtures out of the live catalogue.

Users opt in under Profile. Withdrawing deletes participation, events, invites,
assignment and exposure. Opting out of experimentation deletes the assignment
and its exposure only. Analytics participation expires after 180 days. Install
infra/workers/schedule-growth-retention.sql with pg_cron or schedule
cribwise_growth.purge() daily under a restricted trusted role. Verify the schedule
before launch. Account deletion cascades through private records. Feedback and
purchase records have separate purposes and lifecycles.

## KW-2304 · Acquisition and activation

The Growth tab requires a time-limited analytics grant, live admin deployment and
fresh staff MFA. Every read is audited. Acquisition counts participants whose first
qualified event occurred in the last 30 days, grouped by self-reported or referral
channel. Activation counts a save or comparison during the first seven days.
The denominator includes first events 7–37 days ago. No visitor-level cookie
data or absolute signup conversion is inferred.

## KW-2305 · Engagement and outcomes

Engagement counts distinct participants per event type over 30 days. Outcomes
are chosen, shortlisted and undecided. A participant can report multiple outcomes.
These are voluntary signals. All group counts below ten are omitted. Access remains
restricted because suppression cannot eliminate inference across repeated queries.

## KW-2306 · Retention and commercial reporting

Week-two retention counts an event from day 7 up to day 14 after first activity.
The eligible cohort first participated 14–44 days ago. Commercial reporting
counts distinct buyers by currency and sums amounts less recorded refunds in
minor units. Only reviewed live price IDs in cribwise_growth.live_prices and
paid or refunded orders created during consent in the past 30 days qualify.
Keep test prices out. This is an opt-in product indicator. Use billing systems
for financial reconciliation.

## KW-2307 · Experiment eligibility

The only allowed experiment is calculator-copy-v1. Participants need separate
experiment consent and a comparison of two to six distinct public listings.
A deterministic account and experiment bucket controls rollout and a balanced
split. The assignment is persisted. Operators set a prospective window of up to
60 days, percentage and active state. Keep the definition fixed during a run.
Disable active immediately to stop assignment and exposure. Use a new reviewed
key for another run. There is no arbitrary markup, ranking or content editor.

## KW-2308 · Exposure

The two labels are “Explore the rent calculator” and “Check weekly rent against
contract totals”. Both lead to the same tool. Safety, privacy, prices, evidence,
housing details and all decisions remain unchanged. Exposure is recorded once
after at least half the link is visible in a visible document. The original label
works without consent, assignment or observer support.

## KW-2309 · Evaluation

Hypothesis — a specific label increases calculator link clicks without increasing
undecided responses. The primary metric is the proportion with at least one
tool_opened click in the seven days after exposure. The guardrail is the proportion
with an undecided response during that interval. Pre-exposure events do not count.
Both arms need at least ten participants with completed follow-up. This threshold
protects small groups and does not establish statistical power. Examine response
bias, enrolment balance, confidence and guardrail changes before rollout. There
is no automatic winner or claim of causal impact.

## KW-2310 · Referrals

Participants may issue or revoke a single-use random code. It expires in 14 days.
The recipient enters it voluntarily on first opt-in. Successful redemption consumes
the code and stores only the referral channel on the recipient. No address book,
outbound messaging, referrer leaderboard, payment or persistent social graph is
required. Attribution measures enrolments and cannot establish unique new people.

## KW-2311 · Educational tools

/tools/rent converts weekly rent to average monthly and contract totals and computes
a break-even weekly rent for another contract length. All inputs stay in memory.
The examples use integer pence, 52 weeks per year and a downward rounding rule for
the alternative rent ceiling.

## KW-2312 · Geographic evidence

Enable KRIBWISE_AREA_GUIDES=true only after editorial and source review. Add a
distinct, genuinely useful guide to cribwise_growth.guides with a reviewed date,
expiry and explicitly approved publication. No guides are seeded. Check editorial
text and source attributions for private information. The public projection requires
at least ten distinct published listing URLs from two eligible sources, current
licensing, attribution, retention and matched whole-property rents observed during
the last 30 days. The guide reports an advertised sample median, dates and sources.
It exposes no individual records. No result means HTTP 404.

## KW-2313 · Discovery

Configure KRIBWISE_SITE_ORIGIN with the approved HTTPS origin before the build
and at runtime. The sitemap includes only home, the walkthrough, the calculator
and up to 50 currently eligible reviewed guides. Calculator and guide pages use
canonical links, Open Graph metadata and escaped JSON-LD. The sitemap is empty
and the new pages default to noindex without an approved origin. Keep guide reads
uncached so withdrawn licences and unpublished listings stop qualifying.

## KW-2314 · Feedback

Comparison feedback references the first published listing in the validated basket.
Intelligence feedback references the displayed public listing. The latest fixed
rating per account, listing and context replaces the prior rating. The separate
explanation workflow retains its existing review queue. Neither workflow promotes
feedback into verified evidence. Ratings are voluntary, independent of analytics
consent and removed by scheduled cleanup after 180 days.

## KW-2315 · Validation and rollback

Run npm run typecheck, npm test, npm run test:db, npm run test:migrations and
npm run test:bundle. Synthetic tests cover consent, replay, staging and private
origins, event allowlists, referrals, cohort thresholds, experiment timing, public
projection withdrawal, structured data escaping and calculator rounding.

For rollback disable collection in the settings row, deactivate the experiment,
withdraw guide publication and disable the geographic flag. Leave withdrawal
available through Profile and keep cleanup running. Revoke staff analytics grants
if access must stop. No migration or feature flag enables the administrative route.

