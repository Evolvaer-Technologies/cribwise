import { costAssumptions, evaluateCostScenarios } from "@evolvaer/contracts";

export function scenarios(weeklyMinor: number, raw: unknown) {
  const input = costAssumptions.parse(raw);
  const money = (minorUnits: number) => ({ currency: "GBP", minorUnits });
  const id = "10000000-0000-4000-8000-000000000001";
  // Treat one advertised unit and the caller's additional spending as one cost basket.
  const totals = evaluateCostScenarios({
    currency: "GBP", inventoryComplete: true,
    rent: { amount: { status: "known", value: money(weeklyMinor) }, basis: "property",
      source: "advertised", period: "week", bills: { status: "included" } },
    expenses: [{ category: "other", expense: { id, source: "estimated", basis: "property",
      period: "month", label: "Additional spending", amount: { status: "known", value: money(input.monthlyExtrasMinor) } } }],
  }, [{ id, kind: "range", assumption: "Customer-supplied monthly extras",
    range: { low: money(input.lowMinor), high: money(input.highMinor) } }]);
  return { lowMinor: totals.low.estimatedTotal?.monthly.minorUnits,
    monthlyMinor: totals.central.estimatedTotal?.monthly.minorUnits,
    highMinor: totals.high.estimatedTotal?.monthly.minorUnits,
    limitations: ["One advertised unit plus supplied net monthly extras only. Bounds are scenarios, not probabilities."] };
}
