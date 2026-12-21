# Adaptive housing profiles and intelligence · KW-1201–KW-1212

## Storage and ownership

Migrations [`033_housing_profiles.sql`](../../infra/migrations/033_housing_profiles.sql)
and [`034_adaptive_housing_preferences.sql`](../../infra/migrations/034_adaptive_housing_preferences.sql)
add `public.cribwise_housing_profiles`. Every row is account-owned, protected by
row-level security, and deleted with its Auth account. The migration copies the
existing account display name, household label, weekly budget, and preferred areas
into one default profile where available. No identity document or additional
financial details are required.

Authenticated clients read and edit only their own rows. Updates increment `version`
in a database trigger; the profile manager includes the previously read version in
its update/delete predicate so stale edits fail instead of overwriting newer work.
`set_cribwise_housing_profile_default(p_id, p_version)` changes the default atomically.
Guest profiles use `sessionStorage` and are scoped to the current tab.
The selected account profile is remembered per account in `localStorage`; a guest's
selection is kept in `sessionStorage`. On first load, the default profile is selected.
Each create or update records an immutable snapshot in
`cribwise_housing_profile_versions`. Feedback events reference the profile version
used at the time. Snapshot and event tables are private to the account and cascade
when a profile or account is deleted.

## API contract

The Supabase table contract is generated in
[`database.generated.ts`](../../packages/contracts/database.generated.ts).
Rows contain household type, optional weekly budget and areas, hard constraints,
weighted preferences, destination schedules, financial preferences, recommendation
and feedback permission controls, onboarding completion, default state, timestamps,
and version. The client uses direct table operations guarded by RLS; changing the
default uses the version-checked RPC above.

The pure TypeScript contract and deterministic evaluator live in
[`housing-preferences.ts`](../../apps/web/lib/housing-preferences.ts):

- Household types: `individual`, `couple`, `family`, `student`, `professional`,
  `shared_household`, and `custom`.
- Hard constraints support typed equality and numeric bounds. Evaluation returns
  `satisfied`, `violated`, `unknown`, or `not_applicable`; absent facts remain unknown.
- Weighted preferences have a 1–5 importance, desired value, direction, optional
  numeric acceptable range, and `explicit` or `inferred` provenance.
- Validation rejects malformed values, invalid weights/ranges, duplicate preference
  fields, and contradictory hard bounds before saving.
- Regular destinations link to canonical Location Intelligence results and keep
  their type, weekdays, arrival/departure requirements, active weeks, and overnight
  schedule in the private profile. The Compare commute planner uses those schedules
  with route details entered for each home; routed times are never inferred from
  straight-line distance.
- Financial preferences store optional GBP minor-unit limits for maximum monthly
  expenditure, upfront affordability, monthly contribution, and a retained buffer.
  Compare uses the True Cost Engine's known rent-and-bills subtotal. If additional
  expenses or upfront schedules are missing, affordability remains unknown.
- Recommendation matching can be paused per profile. Activity processing is
  separately opt-in and off by default. When enabled, only explicit shortlist,
  rejection, usefulness, and suggestion-confirmation events are stored. RLS checks
  ownership and current permission; ordinary browsing impressions are not captured.
- Adaptive suggestions require repeated actions on at least three distinct homes.
  They can only add a low-weight area or rent preference, never a hard constraint or
  overwrite an existing weighted preference. A user must confirm before application.
  Inference is limited to housing attributes and does not infer protected traits.

The profile dashboard supports editing/correction, pause controls, activity
permission withdrawal, local JSON export of profile/activity/version history,
preference reset, and deletion. Reset also withdraws activity permission and removes
the profile's saved feedback events in the same version-checked database transaction.
Deleting a referenced listing also removes its associated feedback events.

`housing-intelligence.ts` contains deterministic suggestion rules, financial status
assessment, destination schedule adaptation, and evaluation metrics. Evaluation
reports suggestion acceptance, recommendation usefulness, known hard-constraint
satisfaction (unknowns excluded), rank stability, and usefulness against an
explicit-preference baseline.

The existing profile and onboarding remain available. Housing profiles are optional
and progressively editable: users may add any subset of preferences or skip setup.
The selected profile supplies enabled areas, budgets, hard constraints, and weighted
preferences to house discovery and comparison cards. Inferred preferences retain
provenance and never apply until the user accepts them. The Budget page can save its
weekly limit to the selected profile. Existing group budget visibility remains controlled
by the legacy `shareBudget` privacy preference. Missing property facts never count as a match.

## Validation

Run `npm run test:migrations`, `npm run test:db`, `npm run test:unit`,
`npm run typecheck`, and the focused browser test:

```sh
npm run test:e2e -w @evolvaer/web -- --grep "temporary housing profile"
```
