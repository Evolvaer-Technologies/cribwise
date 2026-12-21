# Employer relocation pilot

## Enabling the pilot

Apply migrations 051 through 059 in order after 050. Use a disposable database first.
The tasks have separate implementation boundaries but share the membership and programme schema.
Build with NEXT_PUBLIC_RELOCATION_ENABLED=true to expose Profile → Relocation and the journey endpoint.
The default is off. The flag controls the web experience. Database permissions apply independently.

### KW-1809 · Employee workspace

The signed-in account sees programmes with active participation and membership.
Use the existing Homes, Compare, Budget and housing assistant from /relocation.
The workspace does not copy those records into a business schema. Home locations for route checks
are entered afresh and kept in component state. The assistant receives general housing context only.

### KW-1810 · Shift matching

Configure RELOCATION_TRANSPORT_URL, RELOCATION_TRANSPORT_TOKEN and RELOCATION_TRANSPORT_PROVIDER
only for an approved HTTPS gateway authorised to process both home and workplace locations.
The server posts origin and destination strings with either arrivalAt or departureAt in ISO format.
The gateway must bind its response to the submitted route and date. It returns a journey matching
transportJourneySchema, kind (scheduled, real_time or estimated), observedAt and validUntil.
Validity must cover the journey. Only dated, sourced results for the configured provider are used.

The database resolves the ISO weekday, local start, overnight finish and timezone. Unknown,
missing, invalid, stale or ambiguous evidence cannot establish feasibility. A verified result
compares a supplied timetable or real-time itinerary with the shift boundaries. It cannot
guarantee a service will run or prove there are no alternatives when a particular trip misses.
The current check excludes journeys more than six hours from the requested boundary.
The route limits each process to 60 shift checks per minute with a 12-second request deadline.
Set aggregate account and spend limits at the gateway before scaling beyond one instance.

### KW-1811 · Working patterns

Select up to seven dated occurrences over the next 90 days for one home. Each shift may use a
different linked workplace. Results retain separate outbound and return evidence for each date.
A missing leg is unknown. An estimated leg prevents a verified round trip.

### KW-1812 · Progress

No automatic sharing. Employees may replace a single stage or withdraw it. Only the account ID
and selected stage appear in the live administration view. Revoking membership clears sharing.
Downloaded reports omit stages and employee identifiers.

### KW-1813 and KW-1814 · Dashboard and reporting

Owners, managers and coordinators can load workplace coverage and voluntary stages.
Each indicator request and JSON download rechecks permissions. The first programme closure
fixes the release, including suppression. No employee filters or repeated recomputation.
Fewer than ten active respondents suppress the release. Binary indicators require at least
ten on each side and round to ten percentage points. Null means unavailable or withheld.
The older programme list returns a nullable participantCount for small groups.

### KW-1815 · Funding

Use the existing Stripe checkout, signed webhooks and server-side commercial catalogue.
Only owners and billing administrators can purchase for an organisation. Configure a dedicated
business_relocation product with explicit terms and one-time, monthly or annual prices.
Do not attach direct product capabilities. Configure a monthly premium.assistant usage policy.
No live prices, provider credentials or policies are installed by the migration.

Under the proposed pilot terms, one paid move funds one allocation for up to
30 days. An active subscription funds one allocation per provider period, ending at the
period boundary. Each allocation grants up to 100 units per calendar month. Revocation
does not replenish the allocation. Reuse the same move reference for retries. Refunds,
subscription cancellation and membership revocation stop the corresponding access.
Existing grants issued before 056 require separate review because they lack funding records.
The commerce reservation ledger supports these allowances. The existing general assistant
continues to operate independently and does not debit a sponsored unit for a free question.

### KW-1816 and KW-1817 · Audit and isolation

Audit rows contain an event ID, organisation, actor where available, event type and time.
They cover administrative writes, dashboard reads and report reads. Employee searches,
journeys, conversations, survey content and milestone values are excluded.
Direct table access is revoked. Set an operational retention policy before a live pilot.
Run npm run test:db and npm run test:migrations against the disposable PostgreSQL harness.
Use npm test, npm run typecheck and npm run build for the application.

### KW-1818 · Evaluation

A participant can contribute to one programme in this pilot. Feedback can be changed
or withdrawn while open before the first closure. Completion, satisfaction (1–5), whole
search hours and journey feasibility are self-reported. Unknown journeys are excluded from
the feasibility denominator. Programme results represent respondents only.
Authorised buyers may submit one non-binding GBP amount per organisation. At pilot close
a trusted operator can run infra/review/relocation-pilot.sql once for the median, suppressed
below ten organisations. No pilot outcomes are inferred from test fixtures.

## Rollback

Disable the web flag and rebuild, stop new catalogue sales, and retain webhook processing
for existing purchases. Disable the new authenticated RPC grants separately if access must
stop immediately. Preserve existing grants, usage, audit and consent records. Use a forward
migration for database corrections and keep the strengthened tenant restrictions in place.

