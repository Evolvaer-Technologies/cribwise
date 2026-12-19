import { z } from "zod";
import { CostRangeSchema, MoneySchema, type MonetaryValue } from "../financial";
import { EntityIdSchema, NonBlankTextSchema } from "../property";
import { EvidenceReferenceSchema } from "../evidence";
import { householdRent } from "../money";
import { normaliseCosts, type CostRate } from "./core";
import { calculateTrueCost, trueCostInput, type TrueCostInput, type TrueCostResult } from "./engine";
import { checkCurrency, evidenceUnion } from "./recurring";

const target = { id: z.union([z.literal("rent"), EntityIdSchema]), assumption: NonBlankTextSchema };
export const costUncertaintySchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...target, kind: z.literal("range"), range: CostRangeSchema }),
  z.strictObject({
    ...target,
    kind: z.literal("conflict"),
    claims: z
      .array(
        z.strictObject({
          amount: MoneySchema,
          evidence: EvidenceReferenceSchema,
        }),
      )
      .min(2),
  }),
]);
export type CostUncertainty = z.input<typeof costUncertaintySchema>;

function annualAmounts(result: TrueCostResult) {
  const amounts = new Map<string, number>();
  if (result.normalisedRent) amounts.set("rent", result.normalisedRent.annual.minorUnits);
  for (const line of [...result.confirmedRecurringExpenses, ...result.estimatedRecurringExpenses])
    amounts.set(line.expense.id, line.annual.minorUnits);
  return amounts;
}

export function evaluateCostScenarios(
  raw: TrueCostInput,
  uncertainties: readonly CostUncertainty[] = [],
) {
  const input = trueCostInput.parse(raw);
  const { currency, rent, expenses } = input;
  const targets = new Map<string, { amount: MonetaryValue; source: string }>([["rent", rent]]);
  for (const line of expenses) targets.set(line.expense.id, line.expense);
  const drivers = z.array(costUncertaintySchema).parse(uncertainties);
  const byId = new Map(drivers.map((d) => [d.id, d]));
  if (byId.size !== drivers.length) throw Error("Repeated uncertainty target");
  for (const driver of drivers) {
    const item = targets.get(driver.id);
    if (!item || item.amount.status === "not_applicable") throw Error("Invalid uncertainty target");
    checkCurrency(item.amount, currency);
    if (driver.kind === "range") {
      const { low, high } = driver.range;
      if (
        item.source === "confirmed" ||
        item.amount.status !== "known" ||
        low.currency !== currency ||
        low.minorUnits > item.amount.value.minorUnits ||
        high.minorUnits < item.amount.value.minorUnits
      )
        throw Error("Bounds must bracket an estimate in the same currency");
    } else {
      const { claims } = driver;
      if (
        claims.some((c) => c.amount.currency !== currency) ||
        new Set(claims.map((c) => c.amount.minorUnits)).size < 2 ||
        evidenceUnion(claims.map((c) => c.evidence)).length !== claims.length
      )
        throw Error("Conflicting amounts require distinct evidence in the same currency");
    }
  }

  function run(side: "low" | "central" | "high") {
    function amount(id: string, original: MonetaryValue): MonetaryValue {
      const driver = byId.get(id);
      if (driver?.kind === "conflict") return { status: "unknown" };
      if (!driver || side === "central") return original;
      return { status: "known", value: driver.range[side] };
    }
    return calculateTrueCost({
      ...input,
      rent: { ...rent, amount: amount("rent", rent.amount) },
      expenses: expenses.map((line) => ({
        ...line,
        expense: { ...line.expense, amount: amount(line.expense.id, line.expense.amount) },
      })),
    });
  }
  const central = run("central"),
    low = run("low"),
    high = run("high");
  const confirmed: CostRate[] = central.confirmedRecurringExpenses.map((l) => l.rate);
  if (central.normalisedRent?.source === "confirmed") {
    const amount = householdRent(rent, input.counts);
    if (amount) confirmed.push({ amount, period: rent.period });
  }
  const knownSubtotal = confirmed.length
    ? normaliseCosts(currency, confirmed, central.tenancy ?? undefined)
    : null;
  const lower = annualAmounts(low),
    upper = annualAmounts(high);
  const sensitivity = drivers
    .flatMap((d) => {
      const min = lower.get(d.id),
        max = upper.get(d.id);
      if (d.kind !== "range" || min === undefined || max === undefined) return [];
      return [{ id: d.id, annualImpact: { currency, minorUnits: max - min } }];
    })
    .sort((a, b) => b.annualImpact.minorUnits - a.annualImpact.minorUnits || (a.id < b.id ? -1 : 1));
  const pointEstimates = central.estimatedRecurringExpenses.map((l) => l.expense.id);
  if (central.normalisedRent && central.normalisedRent.source !== "confirmed")
    pointEstimates.push("rent");
  function summary(result: TrueCostResult) {
    return {
      pricedSubtotal: result.knownSubtotal,
      estimatedTotal:
        result.monthlyCost && result.annualisedCost
          ? { monthly: result.monthlyCost, annual: result.annualisedCost }
          : null,
    };
  }
  return {
    version: "cost-scenarios-v1",
    calculationVersion: central.calculationVersion,
    knownSubtotal,
    low: summary(low),
    central: summary(central),
    high: summary(high),
    sensitivity,
    drivers,
    pointEstimates: pointEstimates.filter((id) => !byId.has(id)),
    unknownExpenseCategories: central.unknownExpenseCategories,
    evidence: evidenceUnion([
      ...central.evidence,
      ...drivers.flatMap((d) => (d.kind === "conflict" ? d.claims.map((c) => c.evidence) : [])),
    ]),
    assumptions: [
      "Heuristic scenarios move all supplied ranges together. Estimates without bounds stay fixed.",
      "Unresolved conflicting amounts are withheld. Sensitivity measures each priced annual charge after coverage.",
      ...drivers.map((d) => d.assumption),
      ...central.assumptions,
    ],
  };
}
