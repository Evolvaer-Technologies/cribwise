# Housing profiles and preference evaluation · KW-1201–KW-1204

## Storage and ownership

Migration [`033_housing_profiles.sql`](../../infra/migrations/033_housing_profiles.sql)
adds `public.cribwise_housing_profiles`. Every row is account-owned, protected by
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

## API contract

The Supabase table contract is generated in
[`database.generated.ts`](../../packages/contracts/database.generated.ts).
Rows contain household type, optional weekly budget and areas, hard constraints,
weighted preferences, onboarding completion, default state, timestamps, and version.
The client uses direct table operations guarded by RLS; changing the default uses the
version-checked RPC above.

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

The existing profile and onboarding remain available. Housing profiles are optional
and progressively editable: users may add any subset of preferences or skip setup.
The selected profile supplies preferred areas to house and comparison discovery.
Comparison cards display hard-constraint states and weighted match summaries, retaining
whether each preference was explicitly chosen or inferred. The Budget page can save its
weekly limit to the selected profile. Existing group budget visibility remains controlled
by the legacy `shareBudget` privacy preference. Missing property facts never count as a match.

## Validation

Run `npm run test:migrations`, `npm run test:db`, `npm run test:unit`,
`npm run typecheck`, and the focused browser test:

```sh
npm run test:e2e -w @evolvaer/web -- --grep "temporary housing profile"
```
