import { z } from "zod";
import type { Money } from "../financial";
import { EntityIdSchema } from "../property";
import { PaymentScheduleSchema } from "../payment-schedule";
import { moneyFromMinor } from "../money";
import { billsInput, resolveBills } from "./bills";
import { cashLedger, upfrontCosts } from "./upfront";
import { sumMoney, termUnits, type CostRate } from "./core";
import { evidenceUnion } from "./recurring";

export const trueCostInput = billsInput.extend({
  cash: cashLedger.optional(),
  schedule: PaymentScheduleSchema.optional(),
  scheduledExpenseIds: z.array(EntityIdSchema).default([]),
});
export type TrueCostInput = z.input<typeof trueCostInput>;
export const calculationVersion = "true-cost-v1" as const;

function termAmount(rate: CostRate, units: NonNullable<ReturnType<typeof termUnits>>) {
  const { days, months } = units;
  const count =
    rate.period === "contract"
      ? 1
      : rate.period === "week"
        ? days / 7
        : rate.period === "month"
          ? months
          : months === null
            ? null
            : months / 12;
  if (count === null || !Number.isInteger(count)) return null;
  return moneyFromMinor(rate.amount.currency, BigInt(rate.amount.minorUnits) * BigInt(count));
}

export function calculateTrueCost(raw: TrueCostInput) {
  const { cash, schedule, scheduledExpenseIds, ...input } = trueCostInput.parse(raw);
  const { currency, rent } = input;
  if (schedule && cash) throw Error("Choose one payment ledger");
  const tenancy = schedule?.tenancy ?? input.tenancy;
  if (schedule) {
    if (schedule.currency !== currency) throw Error("Schedule currency mismatch");
    if (input.tenancy && JSON.stringify(input.tenancy) !== JSON.stringify(schedule.tenancy))
      throw Error("Tenancy dates disagree");
    if (schedule.bills.status !== rent.bills.status) throw Error("Schedule and rent coverage disagree");
    if (schedule.bills.status === "capped" && rent.bills.status === "capped") {
      const a = schedule.bills,
        b = rent.bills;
      if (
        a.period !== b.period ||
        a.cap.status !== b.cap.status ||
        (a.cap.status === "known" &&
          b.cap.status === "known" &&
          a.cap.value.minorUnits !== b.cap.value.minorUnits)
      )
        throw Error("Schedule and rent caps disagree");
    }
  }
  if (
    tenancy &&
    cash &&
    (cash.moveIn < tenancy.start || (tenancy.kind === "fixed" && cash.moveIn >= tenancy.endExclusive))
  )
    throw Error("Move-in outside term");
  const { rates, resolvedExpenses, assumptions, evidence, ...comparison } = resolveBills({
    ...input,
    tenancy,
  });
  assumptions.push(
    "Annualised rates use 52 weeks or 12 months. Deposits and one-off expenses are excluded from recurring comparisons.",
  );
  if (rent.period === "contract")
    assumptions.push(
      "Fixed rent annualised by aligned calendar months, otherwise by the 364-day comparison year.",
    );
  const ledger = schedule
    ? {
        moveIn: schedule.moveIn,
        complete: true,
        payments: schedule.payments.map(({ id, kind, dueOn, amount }) => ({
          paymentId: id,
          kind,
          dueOn,
          amount,
        })),
      }
    : cash;
  const { evidence: cashEvidence, ...upfront } = upfrontCosts(currency, ledger);
  const recurringIds = new Set(input.expenses.map((l) => l.expense.id));
  if (ledger?.payments.some((p) => p.kind === "expense" && recurringIds.has(p.paymentId)))
    throw Error("A recurring expense cannot also be a one-off");
  const ids = new Set(scheduledExpenseIds);
  const scheduledBills = schedule?.payments.some((p) => p.kind === "bills") ?? false;
  const separate = resolvedExpenses.filter((l) => l.expense.amount.status !== "not_applicable");
  const separateIds = new Set(separate.map((l) => l.expense.id));
  if (
    ids.size !== scheduledExpenseIds.length ||
    (!scheduledBills && ids.size) ||
    [...ids].some((id) => !separateIds.has(id))
  )
    throw Error("Invalid scheduled expense references");
  if (scheduledBills && separate.length && !ids.size)
    throw Error("Identify expenses covered by scheduled bills");
  const extra = separate.filter((l) => !ids.has(l.expense.id));
  const horizon = tenancy?.kind === "fixed" ? tenancy.endExclusive : schedule?.horizonExclusive;
  const units =
    tenancy && horizon
      ? termUnits({ kind: "fixed", start: tenancy.start, endExclusive: horizon })
      : null;
  const unscheduledBills = comparison.unknownExpenseCategories.includes("bills") && !scheduledBills;
  const uncertain =
    !input.inventoryComplete ||
    unscheduledBills ||
    (!!schedule && ["unknown", "unconfirmed", "unavailable"].includes(schedule.bills.status));
  const amounts: (Money | null)[] = [];
  if (schedule) {
    assumptions.push(
      "Scheduled payments replace rent and mapped bills. Other charges use complete rate periods only.",
    );
    for (const payment of schedule.payments) {
      if (payment.kind === "rent" || payment.kind === "bills")
        amounts.push(payment.amount.status === "known" ? payment.amount.value : null);
    }
    if (uncertain || extra.length) {
      upfront.upfrontCashRequirement = null;
      assumptions.push(
        "Move-in cash requires a complete payment schedule including separately payable charges.",
      );
    }
  } else if (units) {
    amounts.push(comparison.normalisedRent ? termAmount(rates[0], units) : null);
    assumptions.push("Rate-based term estimate. Partial billing periods require actual instalments.");
  }
  const priced = new Map(
    [...comparison.confirmedRecurringExpenses, ...comparison.estimatedRecurringExpenses].map((p) => [
      p.expense.id,
      p.rate,
    ]),
  );
  if (units)
    for (const line of extra) {
      const matched = priced.get(line.expense.id);
      amounts.push(matched ? termAmount(matched, units) : null);
    }
  const recurringTermCost = units && !uncertain ? sumMoney(currency, amounts) : null;
  const termTotal = sumMoney(currency, [recurringTermCost, upfront.oneOffCost]);
  if (!ledger?.complete) assumptions.push("One-off costs and cash needs require a complete ledger.");
  if (tenancy?.kind === "periodic")
    assumptions.push(
      "An open tenancy has no lifetime total. Any scheduled total covers the stated horizon only.",
    );
  return {
    calculationVersion,
    ...comparison,
    ...upfront,
    unknownPayments:
      ledger?.payments
        .filter((p) => ["unknown", "unavailable"].includes(p.amount.status))
        .map((p) => ({ paymentId: p.paymentId, kind: p.kind })) ?? [],
    scheduleSources: [...new Set(schedule?.payments.map((p) => p.source) ?? [])].sort(),
    recurringTermCost,
    contractCost: tenancy?.kind === "fixed" ? termTotal : null,
    horizonCost: tenancy?.kind === "periodic" ? termTotal : null,
    horizonExclusive: horizon ?? null,
    tenancy: tenancy ?? null,
    costBasis: schedule ? (extra.length ? "schedule_and_rates" : "schedule") : units ? "rates" : null,
    assumptions,
    evidence: evidenceUnion([...evidence, ...cashEvidence]),
  };
}
export type TrueCostResult = ReturnType<typeof calculateTrueCost>;
