import { z } from "zod";
import {
  CurrencySchema,
  RecurringExpenseSchema,
  RentalPriceSchema,
  TenancyDurationSchema,
  type Money,
  type MonetaryValue,
} from "../financial";
import { EvidenceReferenceSchema } from "../evidence";
import { householdRent } from "../money";
import { householdCounts, normaliseCosts, type CostRate } from "./core";

export const expenseCategory = z.enum([
  "council_tax",
  "electricity",
  "gas",
  "water",
  "broadband",
  "parking",
  "commute",
  "other",
  "bills",
]);
export const recurringLine = z.strictObject({
  category: expenseCategory,
  expense: RecurringExpenseSchema,
  evidence: z.array(EvidenceReferenceSchema).default([]),
});
export const recurringInput = z.strictObject({
  currency: CurrencySchema,
  rent: RentalPriceSchema,
  counts: householdCounts.default({}),
  tenancy: TenancyDurationSchema.optional(),
  expenses: z.array(recurringLine),
  inventoryComplete: z.boolean(),
  evidence: z.array(EvidenceReferenceSchema).default([]),
});
export type RecurringInput = z.input<typeof recurringInput>;
export function checkCurrency(value: MonetaryValue, currency: string) {
  if (value.status === "known" && value.value.currency !== currency) throw Error("Mixed currencies");
}
export function evidenceUnion(refs: z.infer<typeof EvidenceReferenceSchema>[]) {
  return [...new Map(refs.map((r) => [r.recordId + "/" + r.revision, r])).values()];
}
// Aggregate only net charges already resolved against the rent package.
export function aggregateRecurring(raw: RecurringInput) {
  const { currency, rent, counts, expenses, inventoryComplete, tenancy, evidence } =
    recurringInput.parse(raw);
  if (new Set(expenses.map((e) => e.expense.id)).size !== expenses.length)
    throw Error("Repeated expense ID");
  checkCurrency(rent.amount, currency);
  const unknown = new Set<string>();
  const rentMoney = householdRent(rent, counts);
  const rentRate = rentMoney ? { amount: rentMoney, period: rent.period } : null;
  const rates: CostRate[] = rentRate ? [rentRate] : [];
  if (!rentRate) unknown.add("rent");
  if (!inventoryComplete) unknown.add("unlisted_expenses");
  const priced = [];
  for (const line of expenses) {
    const { expense } = line;
    checkCurrency(expense.amount, currency);
    if (expense.amount.status === "not_applicable") continue;
    const amount: Money | null = householdRent(
      { ...expenseRate(expense), bills: { status: "not_applicable" } },
      counts,
    );
    if (!amount) {
      unknown.add(line.category);
      continue;
    }
    const rate = { amount, period: expense.period };
    rates.push(rate);
    priced.push({ ...line, rate, ...normaliseCosts(currency, [rate]) });
  }
  const subtotal = rates.length ? normaliseCosts(currency, rates, tenancy) : null;
  return {
    normalisedRent: rentRate
      ? { ...normaliseCosts(currency, [rentRate], tenancy), source: rent.source }
      : null,
    confirmedRecurringExpenses: priced.filter((l) => l.expense.source === "confirmed"),
    estimatedRecurringExpenses: priced.filter((l) => l.expense.source !== "confirmed"),
    unknownExpenseCategories: [...unknown].sort(),
    knownSubtotal: subtotal,
    monthlyCost: unknown.size ? null : (subtotal?.monthly ?? null),
    annualisedCost: unknown.size ? null : (subtotal?.annual ?? null),
    evidence: evidenceUnion([...evidence, ...expenses.flatMap((e) => e.evidence)]),
    rates,
  };
}
function expenseRate({ source, amount, period, basis }: z.infer<typeof RecurringExpenseSchema>) {
  return { source, amount, period, basis };
}
