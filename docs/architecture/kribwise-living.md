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
