# Kribwise Living foundation

## Rollout and isolation

Apply migrations 071–075 in order after 070. Build with NEXT_PUBLIC_LIVING_ENABLED=true
for Profile → My Home and the published listing action. The flag defaults off and controls
web entry points. Database permissions work independently. Use signed-in, non-anonymous
accounts. The private schema uses RLS and revokes direct table access. The authenticated
RPCs check the current account on every operation.

### KW-2101 · Residence contracts

The shared contracts in packages/contracts/living.ts describe the residence, tenancy,
membership, expenses, recorded contributions and utility observations. Workspace ownership
is an administrative role and says nothing about legal property ownership. Invitations
expire after 24 hours. Only the latest invitation is usable, once, by anyone holding the
code. Share it privately. Households support up to 20 active members. Removing someone
also cancels outstanding invitations. Leaving or deleting an account detaches its member
record and replaces the nickname while preserving shared arithmetic. Deleting the owning
account or deleting the home removes the household records.

### KW-2102 · Selecting a home

Choose Set up My Home on a published listing, confirm the name and enter actual dates.
Alternatively create a home manually. The listing reference remains inside the private
schema. Neither occupancy nor the tenancy dates are written back to a listing, public
property passport, API projection, employer programme, community or partner workflow.
No advertised price is treated as an agreed rent.

### KW-2103 · Dashboard

The /my-home page uses the existing design tokens, contextual help and tenancy document
assistant. The month summary shows the signed-in member's agreed shares, recorded
contributions and remainder. Pending proposals stay outside that total. Owners see all
shares and member contributions. Other members see only the total for each assigned
item and their own share. Dates and consumption details stay owner-only.

### KW-2104 and KW-2105 · Expense records and recurrence

The initial currency is GBP. Decimal text is converted directly into integer pence.
The owner can add a one-off item or a weekly, monthly or yearly series with an inclusive
end date up to five years after the first due date. The database materialises each due
date from the original calendar anchor, including shorter months and leap days.
Splits apply per occurrence. Remove from this date truncates the selected and future
occurrences only if none of them have recorded contributions. Create a replacement
schedule for changed prices or household composition.

### KW-2106 · Agreement and contributions

Explicit shares must total the item's cost exactly. Leaving all amounts blank assigns
the expense to the owner. The owner accepts their own portion at creation. Each other
member confirms their own allocation for each occurrence. Contributions are declarations
only. Each write locks the allocation, validates the remaining amount and deduplicates
the request UUID. There is no payment instruction, balance custody or external transfer.

### KW-2107 · Tenancy documents

Owners can upload supported plain text or Markdown files, inspect extracted passages,
download text and delete files immediately. The vault links the existing account-owned
tenancy documents by ID. File contents never enter household tables. Access expires after
seven days. Keep the existing [cleanup schedule](../../infra/workers/schedule-ai-data-purge.sql)
active for physical deletion. Home deletion removes the links. Account originals retain
their independent expiry. Delete files before removing a home for immediate removal.

### KW-2108 · Reminders

The existing notification centre computes My Home reminders when opened. In-app delivery
uses Cost changes preferences, the configured timezone and the existing read action.
Tenancy starts, ends and renewal dates appear 30 days ahead for the owner. Proposed
and outstanding shares appear seven days ahead for the assigned member. Both age out
seven days after the date. Fully recorded shares disappear. No occupancy data enters
email, push, public event processing or marketing.

### KW-2109 · Utilities

Add a utility expense, then record one private consumption observation against that
occurrence. The input requires inclusive start and end dates, up to six decimal places,
a compatible unit and a source of bill, meter or estimate. Electricity uses kWh, gas
uses kWh or cubic metres, and water uses litres or cubic metres. The charge remains on
the original expense. No tariff, conversion factor or inferred usage is applied.

## Validation and rollback

Run npm run test:db, npm run test:migrations, npm run typecheck, npm test and
npm run test:living-smoke. The last command builds an isolated production copy and
tests a synthetic signed-in Chromium session with intercepted database calls. No live
Supabase account is required.

For rollback disable the web flag and rebuild. Disable the new RPC grants separately
and restore the previous alert wrappers if deactivating the backend. Preserve private
records and the existing document cleanup schedule. Do not drop household data during
a rollback.

## Post-move intelligence

Apply migrations 076–080 in order before rolling out the updated My Home client under
the existing Living flag. The operator release in infra/review is separate from migrations.
Keep it out of scheduled jobs and application credentials.

### KW-2110 · Comparing costs

Owners can import their own GBP monitoring snapshot or calculate a new forecast from
weekly rent and net monthly extras. Each copy preserves its calculation version,
timestamp, monthly pence and any available scenario bounds. A locally submitted
forecast is user input, even when it carries the current engine version.

Compare only a full completed UTC tenancy month after the forecast. Check the home,
cost basket and payer scope manually. The total sums expense occurrences due that
month once, including recurring items. Confirm these reflect actual spending before
saving. Contributions are settlement records and do not add to expenditure. An empty
month cannot be compared. A comparison freezes the confirmed total. Delete and
recreate it after correcting the ledger. Deleting a forecast removes dependent results.

### KW-2111 · Maintenance

Each owner-only entry has a title, date, completion state and optional correspondence.
Upload evidence through the existing text vault and refresh links. Evidence references
expire with the original after seven days. Deleting an entry leaves the original under
vault control. Deleting the original removes the link.

### KW-2112 · Moving tasks

Move-in and move-out lists store separate, editable dated tasks. The owner can add,
complete, reopen or remove each item. Tasks cannot carry correspondence or files.

### KW-2113 · Outcome review

Research requires a separate opt-in to a single comparison per account. No application
role can read the study tables directly. Before a release, a trusted reviewer must
check eligibility, pre-period provenance, category, approved engine version, comparable
scope and completeness. Leave verified_at null on uncertain or unreviewed samples.
Record the verification timestamp against the specific permission and consent timestamp
reviewed. Consent changes clear review. A changed month withdraws that permission.

At study close, a trusted operator runs infra/review/living-release.sql once. It
rechecks totals and produces one frozen internal report. Category and version cells
need ten owners. Bounds coverage independently needs ten ranges. Absolute errors are
capped at £10,000 per case and the mean rounds to pounds. Coverage rounds to ten
percentage points. There are no public listings, model training jobs or external API
feeds connected to this report. Withdrawal removes the source permission. Previously
released summaries remain. Suppression alone does not guarantee anonymity.

### KW-2114 · Model comparison

Run npm run evaluate:living for synthetic checks. For an independently approved
held-out paired dataset use npm run evaluate:living -- /protected/path/input.json.
See evaluation/living.mjs for the fixture format. Use opaque unique case IDs, one
case per consenting owner, a frozen deterministic baseline and a separately versioned
candidate computed before the period. Keep reviewed files outside the repo. The
evaluator trusts the supplied review flags and cannot itself establish consent.
It reports category-level signed bias, MAE, RMSE and paired MAE reduction in pence.
Positive reduction indicates lower candidate error. Scenario coverage measures the
fraction inside supplied bounds. Calibration gap requires declared confidence and is
empirical coverage minus nominal confidence. Small groups return no metric.

### KW-2115 · Living Plus

Grant living.plus through central commerce entitlements. The server checks this
capability for every twelve-month trend request. Missing months remain empty. Core
record keeping, comparison, export and deletion remain available without Plus.

### KW-2116 · Access

Only the owner has access to the journal, forecasts, comparisons, research controls
and vault. Active members see their own shares and contributions on assigned expenses.
Owners see the ledger but can correct only their own contributions. Leaving revokes
access and detaches the member identity from retained entries.

### KW-2117 · Lifecycle

Export downloads role-filtered JSON and excludes file bodies. Download originals
separately. Correct contributions in place or enter zero to remove one. Remove and
replace a utility observation to correct it. Closure permanently stops reminders,
revokes invitations and other memberships, withdraws participation and leaves a
private owner archive. Deleting the home cascades through household records. Account
documents and upstream financial snapshots have independent lifecycles.

### KW-2118 · Feedback pilot

A separate voluntary survey records expense usefulness from 1 to 5, monthly willingness
to pay including zero, and the first dashboard return on days 30–36 after enrolment.
The frozen report includes mean usefulness and median stated price with ten responses.
Retention requires ten participants with 37 days of follow-up. Closure and withdrawal
remove participants before release, so this measures remaining volunteers and can
overstate retention. Evaluate cost improvement separately with the paired model check.
Synthetic results establish neither customer demand nor model improvement.
