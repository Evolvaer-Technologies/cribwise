# Household decision engine

Private group decisions use the group-scoped tables added in
[`035_household_decision_engine.sql`](../../infra/migrations/035_household_decision_engine.sql)
and [`036_private_group_collaboration.sql`](../../infra/migrations/036_private_group_collaboration.sql),
with household configuration and consented budget aggregation in
[`038_household_decision_foundation.sql`](../../infra/migrations/038_household_decision_foundation.sql).
Collective intelligence, immutable decision snapshots, private viewing notes,
member-only in-app reminders and optional outcome feedback are added by
[`039_collective_housing_intelligence.sql`](../../infra/migrations/039_collective_housing_intelligence.sql).
They extend the authenticated Groups experience; the sample GroupBoard remains a
separate, browser-only example.

## Data and access

- `cribwise_group_member_preferences` stores typed hard constraints and weighted
  preferences per member. Other members can read them only after the owner opts
  in. An optional self-reported affordability status is shared only with that
  same opt-in. Budget aggregation has separate explicit consent.
- `cribwise_group_private_inputs` stores a member's weekly budget limit and
  monthly, upfront and tenancy-period affordability limits, plus destinations.
  Row-level security restricts these values to that member. The member-authorised
  `get_cribwise_group_budget_totals` RPC returns only consented sums, contributor
  counts and completeness metadata, never individual financial rows.
- `cribwise_group_profiles` stores an optional household type. Members can read
  it; only the group owner can create or change it.
- `cribwise_group_requirements` stores proposals, with
  `cribwise_group_requirement_votes` recording each member's explicit agreement.
  A requirement is active only when every current member agrees. A declined or
  pending proposal never overwrites an individual's constraints.
- `cribwise_group_votes` stores a member's explicit A/B comparison vote.
- `cribwise_group_shortlists` stores each member's own shortlist choice for a
  shared comparison.
- `cribwise_group_discussions` stores comparison-linked messages visible only
  to current group members.
- `cribwise_group_viewings` stores proposed viewing times and notes;
  `cribwise_group_viewing_responses` records each member's attendance response.
- `cribwise_group_viewing_reminders` stores each member's own in-app reminder;
  reminders are not email or push notifications.
- `cribwise_group_viewing_observations` stores author-private notes by default;
  authors may explicitly share individual observations with the household.
- `cribwise_group_decision_snapshots` stores immutable historical snapshots.
  A snapshot can be recorded only when every current member voted for the same
  option. It preserves the agreed comparison if its live comparison is later
  removed. Snapshots contain shared preferences, never private budgets or
  destinations.
- `cribwise_group_outcome_feedback` stores optional affordability, commute and
  satisfaction feedback. It is private by default, individually deletable, and
  visible to the group only after the member opts in.
- `cribwise_group_allocations` stores a proposed GBP expense split, and
  `cribwise_group_allocation_votes` records each member's approval. Allocations
  are described as final only after every current member approves.

Every group-scoped row is protected by membership RLS and group-scoped foreign
keys. Leaving, removal, or account deletion cascades that member's personal
preferences, reminders, observations and feedback, and immediately revokes
access. Immutable group-level snapshots remain available to current members.
Comparison and allocation links are constrained to the same group.

## Calculations

[`household-decision.ts`](../../apps/web/lib/household-decision.ts) exposes
`HOUSEHOLD_DECISION_VERSION` (`household-decision-v2`), deterministic conflict
detection, per-member candidate evaluation, average/minimum/balanced collective
models and non-dominated trade-off analysis. Conflicts use only explicitly
shared preferences and are shown without member identifiers. Private budgets
and destinations are not inspected. Hard constraints remain separate from
suitability; unknown evidence never becomes compliance. Majority voting is a
separate baseline and cannot override model results or automatically accept a
decision.

Equal, custom, room-based, proportional and fixed-plus-equal-remainder expense
splits use deterministic whole-pence calculations and must reconcile exactly
to the expense total. Proportional remainder pennies are assigned by largest
remainder, breaking ties by the submitted member order. Finalising any proposed
allocation still requires every current member's agreement.

Viewing availability is distinct from optional viewing observations.
Observations and outcome feedback default to author-private. An in-app reminder
is a persisted schedule shown when the member next visits the household page;
the application does not send push or email reminders.

Collective mandatory status includes individual requirements and unanimously
agreed shared requirements. A violation or unknown result is preserved even if
the collective suitability score is high. Evidence coverage and limitations are
reported separately from suitability. No LLM is used to calculate rankings or
allocations.

The current group-comparison records do not contain authorised True Cost
results. Therefore household budget totals are displayed separately and are not
compared against rent-only amounts as a substitute for True Cost.

## Client workflows

`HouseholdDecisionPanel` is mounted only in a selected private group. Members
can add and remove personal requirements and weighted preferences, opt in or
out of sharing, copy only explicit requirements and weighted preferences from
their own housing profiles, keep financial inputs private, propose and approve
shared requirements, cast comparison votes, record unanimous decisions and
share optional post-decision feedback. Voting records members' choices but does
not choose a home or allocation on their behalf.

The viewing flow proposes times and gathers availability; it does not book an
appointment with a landlord or agent. The example GroupBoard is not treated as a
private-group service, and its sample chat/votes are not used as persisted
household decisions.
