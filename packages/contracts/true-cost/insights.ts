import { calculateTrueCost, type TrueCostInput } from "./engine";
import { evaluateCostScenarios, type CostUncertainty } from "./scenarios";
import { termUnits, sumMoney } from "./core";
import type { Money } from "../financial";

export type FinancialOption = {
  id: string;
  input: TrueCostInput;
  drivers?: CostUncertainty[];
  annualTravelMinutes?: number | null;
};
function difference(a?: number | null, b?: number | null) {
  return a == null || b == null ? null : a - b;
}
// Compare a one-time premium with annualised savings, excluding deposits and prepaid rent.
function crossover(premium: number | null, annual: number | null) {
  if (!premium || !annual || Math.sign(premium) === Math.sign(annual)) return null;
  const saving = BigInt(Math.abs(annual));
  const months = (BigInt(Math.abs(premium)) * BigInt(12) + saving - BigInt(1)) / saving;
  return months > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(months);
}
export function financialInsights(options: FinancialOption[]) {
  if (!options.length || new Set(options.map((o) => o.id)).size !== options.length)
    throw Error("Provide unique options");
  const currency = options[0].input.currency;
  const facts = options.map(({ id, input, drivers, annualTravelMinutes }) => {
    if (!id.trim() || input.currency !== currency) throw Error("Invalid option or mixed currencies");
    if (
      annualTravelMinutes != null &&
      (!Number.isSafeInteger(annualTravelMinutes) || annualTravelMinutes < 0)
    )
      throw Error("Invalid time");
    const cost = calculateTrueCost(input),
      scenario = evaluateCostScenarios(input, drivers);
    const disputed = new Set(scenario.drivers.filter((d) => d.kind === "conflict").map((d) => d.id));
    const travel = [...cost.confirmedRecurringExpenses, ...cost.estimatedRecurringExpenses].filter(
      (l) => l.category === "commute",
    );
    return {
      id,
      advertisedAnnualRent:
        input.rent.source === "advertised" && !disputed.has("rent")
          ? (cost.normalisedRent?.annual ?? null)
          : null,
      upfront: cost.upfrontCashRequirement,
      oneOff: cost.oneOffCost,
      contractDays: cost.tenancy ? (termUnits(cost.tenancy)?.days ?? null) : null,
      annualTravelMinutes: annualTravelMinutes ?? null,
      annualCommute:
        travel.length && !scenario.unknownExpenseCategories.includes("commute")
          ? sumMoney(
              currency,
              travel.map((l) => l.annual),
            )
          : null,
      total: scenario.central.estimatedTotal,
      low: scenario.low.estimatedTotal,
      high: scenario.high.estimatedTotal,
      unknown: scenario.unknownExpenseCategories,
      pointEstimates: scenario.pointEstimates,
      sensitivity: scenario.sensitivity,
      conflicts: [...disputed],
      evidence: scenario.evidence,
      version: scenario.calculationVersion,
    };
  });
  type Fact = (typeof facts)[number];
  function lowest(get: (item: Fact) => Money | null | undefined) {
    const amounts = facts.map((f) => get(f)?.minorUnits);
    const min = amounts.reduce<number>((m, v) => (v === undefined ? m : Math.min(m, v)), Infinity);
    return {
      ids: facts.filter((_, i) => amounts[i] === min).map((f) => f.id),
      complete: !amounts.includes(undefined),
    };
  }
  const base = facts[0];
  const differences = facts.slice(1).map((f) => {
    const annual = difference(f.total?.annual.minorUnits, base.total?.annual.minorUnits);
    const premium = difference(f.oneOff?.minorUnits, base.oneOff?.minorUnits);
    const months = crossover(premium, annual);
    return {
      id: f.id,
      relativeTo: base.id,
      annualMinor: annual,
      monthlyMinor: difference(f.total?.monthly.minorUnits, base.total?.monthly.minorUnits),
      contractDays: difference(f.contractDays, base.contractDays),
      annualTravelMinutes: difference(f.annualTravelMinutes, base.annualTravelMinutes),
      annualCommuteMinor: difference(f.annualCommute?.minorUnits, base.annualCommute?.minorUnits),
      breakEven:
        months === null
          ? null
          : {
              months,
              recoveringOption: premium! > 0 ? f.id : base.id,
              basis: "constant_annualised_rates" as const,
            },
    };
  });
  return {
    currency,
    facts,
    differences,
    lowestAdvertisedRent: lowest((f) => f.advertisedAnnualRent),
    lowestTotal: lowest((f) => f.total?.annual),
    lowestUpfront: lowest((f) => f.upfront),
  };
}
