# KW-608 · Recurring cost scenarios

Call `evaluateCostScenarios(input, drivers)` from `@evolvaer/contracts` with a True Cost input. This opt-in projection covers recurring household living costs. Continue using `calculateTrueCost` for move-in cash, scheduled payments and contractual obligations. Existing comparisons remain unchanged.

## Reading the result

- `knownSubtotal` includes only confirmed payable rates, including confirmed rent. It is null when none are priced. A confirmed zero remains zero.
- Each of `low`, `central` and `high` includes a `pricedSubtotal` covering confirmed and estimated charges with usable amounts. Display this as a subtotal even if the inventory is incomplete.
- Each `estimatedTotal` contains monthly and annual amounts or is null. Every unresolved payable category and an incomplete inventory block all three totals. Expenses covered entirely by rent do not require a separate price.
- `drivers` preserves the submitted assumptions and competing claims. Check `unknownExpenseCategories` and `pointEstimates` alongside sensitivity. A missing range does not imply certainty.

## Supplying evidence

Identify rent with `rent` and other expenses by their existing UUID. Supply at most one driver per target. Express each amount in the original rate period, price basis and currency, in integer minor units. Attach evidence for bounds to the underlying input. For example, given an estimated monthly household water expense of £30 with separate billing, use the following driver.

```ts
const result = evaluateCostScenarios(input, [{
  id: waterExpenseId,
  kind: "range",
  range: {
    low: { currency: "GBP", minorUnits: 2000 },
    high: { currency: "GBP", minorUnits: 4500 },
  },
  assumption: "Metered use varies with occupancy.",
}])
```

The original estimate supplies the central value. Bounds must contain it. Confirmed rates stay fixed. Each scenario reruns the same household scaling, allowances, caps and rounding. All ranged charges move together. These are heuristic scenarios with no probability or coverage guarantee.

Sensitivity ranks priced ranges by the difference in annual payable cost between their high and low endpoints, breaking ties by ID. The example contributes £300 of annual variation before any allowances. Independent documented excess charges stay fixed when gross rates vary. Rankings can describe the priced portion of an incomplete household budget.

Use `kind: "conflict"` with an assumption and at least two distinct evidence references in `claims`, each containing `amount` and `evidence`. Compare like periods and bases before submitting. The engine withholds the disputed amount even if the original source was confirmed. It never averages competing quotes.

To recalculate, replace the affected amount, source and evidence in a fresh input and remove resolved conflicts or obsolete bounds. Call the function again. Keep prior claims in the evidence history. The function performs no persistence or external requests. Apply the same access restrictions to results and assumptions as to their inputs.
