import { z } from "zod";
import { BillsSchema, MoneySchema, type Bills, type MonetaryValue } from "../financial";
import { NonBlankTextSchema } from "../property";
import { householdRent, moneyFromMinor } from "../money";
import { aggregateRecurring, checkCurrency, recurringInput, recurringLine } from "./recurring";

const adjustment = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("included_amount"), amount: MoneySchema, note: NonBlankTextSchema }),
  z.strictObject({ kind: z.literal("excess"), amount: MoneySchema, note: NonBlankTextSchema }),
  z.strictObject({
    kind: z.literal("fair_use"),
    unit: z.enum(["kWh", "litre", "m3", "GB"]),
    limit: z.int().nonnegative(),
    usage: z.int().nonnegative(),
    pricePerUnit: MoneySchema,
    note: NonBlankTextSchema,
  }),
]);
const billLine = recurringLine.extend({
  coverage: BillsSchema.optional(),
  adjustment: adjustment.optional(),
});
export const billsInput = recurringInput.extend({ expenses: z.array(billLine) });
export type BillsInput = z.input<typeof billsInput>;
const packageCategories = new Set(["electricity", "gas", "water", "broadband", "bills"]);
const known = (value: z.infer<typeof MoneySchema>): MonetaryValue => ({ status: "known", value });

export function resolveBills(raw: BillsInput) {
  const input = billsInput.parse(raw);
  const { rent, expenses, currency, counts } = input;
  const assumptions: string[] = [];
  const inherited = expenses.filter((l) => !l.coverage && packageCategories.has(l.category));
  if (rent.bills.status === "capped") checkCurrency(rent.bills.cap, currency);
  if (new Set(expenses.map((l) => l.expense.id)).size !== expenses.length)
    throw Error("Repeated expense ID");
  if (
    expenses.some((l) => l.category === "bills") &&
    expenses.filter((l) => packageCategories.has(l.category)).length > 1
  )
    throw Error("Use either bundled bills or itemised utilities");
  const resolved = expenses.map(({ coverage, adjustment, ...line }) => {
    const e = line.expense;
    checkCurrency(e.amount, currency);
    const rule: Bills =
      coverage ?? (packageCategories.has(line.category) ? rent.bills : { status: "excluded" });
    if (rule.status === "capped") checkCurrency(rule.cap, currency);
    if (adjustment && rule.status !== "partial" && rule.status !== "capped")
      throw Error("Adjustment requires partial or capped coverage");
    const reason = (text: string) => assumptions.push(e.label + " · " + text);
    const net = (amount: MonetaryValue) => ({
      ...line,
      expense: { ...e, amount, basis: "property" as const, source: "estimated" as const },
    });
    if (
      e.amount.status === "not_applicable" ||
      rule.status === "included" ||
      rule.status === "not_applicable"
    ) {
      reason(rule.status === "included" ? "Covered by rent" : "Not applicable");
      return net({ status: "not_applicable" });
    }
    if (rule.status === "excluded") return line;
    if (adjustment) {
      if (!line.evidence.length) throw Error("Excess scenarios require supporting evidence");
      reason(adjustment.note);
      if (adjustment.kind === "fair_use") {
        const { usage, limit, pricePerUnit, unit } = adjustment;
        checkCurrency(known(pricePerUnit), currency);
        reason("Fair use " + limit + " " + unit + " per " + e.period + " against " + usage + " " + unit);
        return net(
          known(
            moneyFromMinor(
              currency,
              BigInt(Math.max(usage - limit, 0)) * BigInt(pricePerUnit.minorUnits),
            ),
          ),
        );
      }
      checkCurrency(known(adjustment.amount), currency);
      if (adjustment.kind === "excess") return net(known(adjustment.amount));
      if (rule.status !== "partial") throw Error("Included amount requires partial coverage");
    }
    const allowance =
      adjustment?.kind === "included_amount"
        ? adjustment.amount
        : rule.status === "capped" &&
            rule.period === e.period &&
            rule.cap.status === "known" &&
            (coverage || inherited.length === 1)
          ? rule.cap.value
          : null;
    if (!allowance) {
      reason("Separate charge unresolved (" + rule.status + ")");
      return net({ status: "unknown" });
    }
    const { amount, basis, period, source } = e;
    const gross = householdRent({ amount, basis, period, source, bills: rule }, counts);
    if (!gross) return net({ status: "unknown" });
    reason("Household allowance deducted once per " + e.period);
    return net(
      known(moneyFromMinor(currency, BigInt(Math.max(0, gross.minorUnits - allowance.minorUnits)))),
    );
  });
  const packageMissing =
    !expenses.some((l) => packageCategories.has(l.category)) &&
    !["included", "not_applicable"].includes(rent.bills.status);
  const result = aggregateRecurring({ ...input, expenses: resolved });
  if (packageMissing) {
    result.unknownExpenseCategories.push("bills");
    result.monthlyCost = null;
    result.annualisedCost = null;
  }
  return { ...result, assumptions, resolvedExpenses: resolved };
}
