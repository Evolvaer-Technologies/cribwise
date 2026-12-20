# Commuting cost engine (KW-607)

The Compare page and saved comparison view contain a private weekly planner. Choose a home to edit its journeys. Visits, days and required arrival and departure times apply to every option. The routes, prices and passes remain specific to the selected home. Only the first outbound leg can start with a saved structured journey estimate. A return route always needs its own inputs. Prices and rankings in the existing comparison stay unchanged.

## Engine inputs

Call `estimateCommute(plan)` from `@evolvaer/contracts`. Supply a currency, a representative Monday (weekOf), destinations and optional recurring charges. Use one entry per workplace, school, university or other regular visit pattern. A second shift pattern can use another entry. Omit home-working days. Zero travel weeks means no journeys. For each active day there is one trip each way. All patterns are independent round trips. The engine does not chain destinations or validate overlapping commitments.

Each leg contains modes, total minutes including connections, transfers, charges and optional passId. For a mixed route include all used modes. Transit needs departure times for the full journey including any initial walking or driving. The engine uses a constant journey duration per leg and assumes unregulated modes are usable when duration is supplied. It cannot assess road closures, traffic or the safety of a route.

### Timetable semantics

- Use local 24-hour HH:mm times. Weekday keys 1–7 run Monday through Sunday. A dates entry overrides the weekly service for that exact calendar day, including an empty array. No timetable entry means unknown. An empty list means service is explicitly unavailable.
- A finish earlier than the start advances the return to the next day. Equal times are ambiguous and rejected. Outbound departures must reach the destination by the start within the permitted early-arrival window. Return departures must start at or after the finish within the permitted waiting window. Both default to 60 minutes. Search includes adjacent dates when a window crosses midnight.
- A listed service outside the permitted window is impractical. Missing evidence in a required window leaves availability unknown unless a usable journey is found. No daytime service is projected into night hours.
- The planner uses recurring weekday patterns. The programmatic interface also accepts dated overrides. Annualisation repeats the selected reference week. It does not simulate daylight-saving changes, cancellations, holidays or seasonal timetables. Check the actual service for the travel date.

## Expenses and uncertainty

Amounts are integer minor units in one currency. Each direction's fares, fuel, parking, tolls and other selected costs are multiplied by visits per week and active weeks. Enter a daily parking or return fare once. A zero or empty list explicitly records no additional charge. A null charge or null list makes the expense total unknown. Provide the fuel cost per trip directly. No fuel price is assumed.

Recurring passes, parking or other subscriptions are paid year-round. Charge each subscription once with a unique UUID. Reference the same pass from all covered legs. A fare and a covering pass on the same leg are rejected. Label every charge user_entered or provider_estimate. No live routing or fare provider is connected.

Results include annual charges by type and source, monthly and annual totals, travel minutes, separate early arrival and waiting minutes, transfer counts, direction-level availability, assumptions and uncertainty. Monthly costs divide the complete annual total by 12 with half-up rounding. Infeasible journeys retain conditional estimates for comparison.

## True Cost and privacy

Use `trueCostWithCommute(input, plan, expenseId)` for a single aggregated annual travel expense in the [True Cost Engine](true-cost-engine.md). Use a stable expense ID. Remove any overlapping transport lines first. Unresolved, unavailable and impractical journeys make the commute category unknown. Housing bills inclusion never absorbs travel automatically. A partial year requires an explicit payment schedule for a contractual total.

The planner asks for destination types without workplace addresses or employer names. Shifts and timetable edits stay in component memory and are cleared on closing. Nothing is appended to the comparison, exports, group snapshots, analytics or AI requests. The True Cost result contains aggregate financial data only. Keep detailed estimates private because even trip counts and overnight indicators can reveal routines.

Run npm run test:unit, npm run test:integration and npm run test:e2e. Synthetic examples cover overnight exceptions, hybrid patterns, costs, privacy and mobile comparisons.
