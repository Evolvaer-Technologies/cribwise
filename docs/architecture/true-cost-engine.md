# Core True Cost Engine

KW-601 through KW-605 expose `calculateTrueCost`, `TrueCostInput`, `trueCostInput` and `TrueCostResult` from `@evolvaer/contracts`. The calculation version is `true-cost-v1`. The entry point is opt-in. No existing display, comparison score, ranking, stored snapshot or route invokes it automatically.

## Example

This synthetic fixed tenancy has six monthly payments. The complete cash ledger includes the first rent payment, a refundable deposit and a moving expense.

```ts
import { calculateTrueCost } from "@evolvaer/contracts";
const amount = (minorUnits: number) => ({
  status: "known" as const, value: { currency: "GBP", minorUnits }
});
const moveIn = "2027-01-01";
const result = calculateTrueCost({
  currency: "GBP",
  tenancy: { kind: "fixed", start: moveIn, endExclusive: "2027-07-01" },
  rent: {
    period: "month", basis: "property", amount: amount(90000),
    source: "confirmed", bills: { status: "included" }
  },
  expenses: [],
  inventoryComplete: true,
  cash: {
    moveIn, complete: true,
    payments: [
      { paymentId: "00000000-0000-4000-8000-000000000001", kind: "rent", dueOn: moveIn, amount: amount(90000) },
      { paymentId: "00000000-0000-4000-8000-000000000002", kind: "deposit", dueOn: moveIn, amount: amount(95000) },
      { paymentId: "00000000-0000-4000-8000-000000000003", kind: "expense", dueOn: moveIn, amount: amount(7000) }
    ]
  }
});
```

The monthly comparison is £900 and the annualised comparison is £10,800. The six-month cost is £5,470 including moving expenses. Cash required by move-in is £1,920 including the £950 refundable deposit.

## Input and output boundaries

- Supply one authorised household and currency per calculation. Use [KW-302 money and payment contracts](financial-domain-model.md). Rates with person or room basis require positive people or rooms counts. Payment amounts already represent the payer's obligation. No household multiplier is applied to a payment.
- Each expense has a stable ID, category, recurring expense, optional coverage and optional evidence references. Pass applicable charges once. Reuse the same identity for the same obligation across sources and reconcile duplicates before calling the engine. Repeated IDs and simultaneous bundled and itemised utility charges are rejected.
- Provide inventoryComplete explicitly. Set it to false if further costs may be missing. Represent unresolved charges with their category and unknown amount. Use not_applicable for an expense known to be irrelevant. Missing data produces null totals and unknownExpenseCategories. knownSubtotal is only a partial view. Invalid input, conflicting currencies, negative values and unsafe integer overflow throw.
- Only confirmed amounts enter confirmedRecurringExpenses. The estimated group includes advertised and user-reported amounts with their original source. Adjusted excess calculations are scenarios. The rent source stays on normalisedRent. Pass rent, schedule and general evidence as top-level references. Line and cash references are merged by record ID and revision.
- All calculations use integer minor units with BigInt intermediates. Half-minor-unit ties round upwards. Comparison rates are summed before rounding each period. Fixed prices use aligned calendar months where possible and the 52-week convention otherwise. Actual term obligations are separate.

## Bill coverage

Rent coverage applies by default to water, broadband, gas, electricity and a single combined bills line. Council tax, parking and other separately supplied charges default to excluded from rent. Specify line coverage to override defaults. Unconfirmed packages without itemisation keep bills unknown. A partial package needs explicit line coverage or an evidenced adjustment. A monetary cap can be deducted once from a matching household period. Represent a shared allowance with a single bundled rate. Do not repeat it across categories.

An adjustment requires supporting evidence and a note. Use included_amount for a partial household allowance, excess for a documented net charge, or fair_use for integer usage and limit with a minor-unit price per matching unit. These are household scenarios per expense period. For fractional unit rates, contract-wide allowances or different reset periods supply the documented net excess or actual payment schedule. No automatic averaging across reset boundaries is performed.

## Dates and payments

Use either a complete KW-302 schedule or a cash ledger. The schedule validates contiguous rent and applicable bill coverage. Rent instalments replace the rate-based term rent. Where a combined bill schedule covers itemised costs, specify scheduledExpenseIds so those rates are excluded from the term sum. The comparison always uses original rates. Other separate charges still need complete billing periods and move-in cash remains unknown if the schedule omits them.

Without a schedule, fixed-term estimates require whole weeks, aligned months or aligned years for each respective rate. A contract price applies once. Partial billing periods need actual payment amounts. Open periodic tenancies have no contractCost. A dated periodic schedule can provide a separate horizonCost. All end dates are exclusive.

Cash completeness covers all one-off costs, deposits and payments due by move-in. An explicitly complete empty ledger asserts none. Absence of a ledger leaves one-off costs, deposits and cash unknown. The engine can still show recurringTermCost. Contract and horizon totals include non-recoverable one-offs once. A deposit with an unknown amount can block cash without blocking contractual cost. Initial rent and bill references never become additional expenses.

## Integration checks

Supply one selected energy scenario or its constituent fuels, one relevant council tax scenario and the applicable KW-508 recurring expenses. Preserve stable identifiers, inclusion decisions and source revisions. Avoid adding alternate representations such as a service subtotal alongside its component lines. The engine performs no retrieval or eligibility determination.

Run npm run test:unit for the independent suites in apps/web/tests/unit/true-cost. The Oak House and The Mill tests use the existing synthetic fixtures and verify £7,242 over 51 weeks and £6,424 over 44 weeks respectively, excluding deposits.
