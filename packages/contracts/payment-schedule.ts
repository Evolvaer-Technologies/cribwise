import { z } from "zod";
import { EntityIdSchema, NonBlankTextSchema } from "./property";
import {
  BillsSchema,
  CurrencySchema,
  ExpenseSourceSchema,
  MonetaryValueSchema,
  OneOffExpenseSchema,
  RefundableDepositSchema,
  TenancyDurationSchema,
  type MonetaryValue,
  type UpfrontPayment,
} from "./financial";
import { moneyFromMinor } from "./money";

// Schedule entries are actual amounts due for this payer, never unit rates.
const instalment = z.strictObject({
  id: EntityIdSchema,
  label: NonBlankTextSchema,
  source: ExpenseSourceSchema,
  kind: z.enum(["rent", "bills"]),
  amount: MonetaryValueSchema,
  dueOn: z.iso.date(),
  start: z.iso.date(),
  endExclusive: z.iso.date(),
});
const individual = z
  .union([OneOffExpenseSchema, RefundableDepositSchema])
  .refine((item) => item.basis !== "unknown", "Resolve payment basis before scheduling");

export const PaymentScheduleSchema = z
  .strictObject({
    currency: CurrencySchema,
    tenancy: TenancyDurationSchema,
    horizonExclusive: z.iso.date().optional(),
    moveIn: z.iso.date(),
    bills: BillsSchema,
    payments: z.array(z.union([instalment, individual])).min(1),
  })
  .superRefine((schedule, ctx) => {
    const { tenancy, horizonExclusive, moveIn, payments, bills, currency } = schedule;
    const end = tenancy.kind === "fixed" ? tenancy.endExclusive : horizonExclusive;
    function reject(message: string) {
      ctx.addIssue({ code: "custom", message });
    }
    if (!end || end <= tenancy.start || (tenancy.kind === "fixed" && horizonExclusive !== undefined)) {
      return reject("Use the fixed term end or supply a periodic horizon");
    }
    if (moveIn < tenancy.start || moveIn >= end) reject("Move-in must fall within the scheduled term");
    if (new Set(payments.map((p) => p.id)).size !== payments.length) reject("Duplicate payment ID");
    if (
      bills.status === "capped" &&
      bills.cap.status === "known" &&
      bills.cap.value.currency !== currency
    ) {
      reject("Cap currency mismatch");
    }
    for (const { amount } of payments) {
      if (amount.status === "not_applicable") reject("Omit non-applicable payments");
      if (amount.status === "known" && amount.value.currency !== currency)
        reject("Payment currency mismatch");
    }
    // Coverage intervals anchor obligations even if the due date is outside the term.
    for (const kind of ["rent", "bills"] as const) {
      const rows = payments
        .filter((p): p is z.infer<typeof instalment> => p.kind === kind)
        .sort((a, b) => a.start.localeCompare(b.start));
      if (kind === "bills") {
        if (!rows.length) continue;
        if (bills.status === "included" || bills.status === "not_applicable")
          reject("Unexpected bills charge");
      }
      let next = tenancy.start;
      for (const row of rows) {
        if (row.start !== next || row.endExclusive <= row.start) {
          reject("Missing, overlapping or invalid " + kind + " coverage");
        }
        next = row.endExclusive;
      }
      if (next !== end) reject("Incomplete " + kind + " schedule");
    }
  });
export type PaymentSchedule = z.infer<typeof PaymentScheduleSchema>;

export function summarizeSchedule(input: PaymentSchedule) {
  const { currency, payments, moveIn, bills } = PaymentScheduleSchema.parse(input);
  const upfront: UpfrontPayment[] = payments
    .filter((p) => p.dueOn <= moveIn)
    .map(({ id, kind, amount, dueOn }) => ({ paymentId: id, kind, amount, dueOn }));
  const unresolvedBills =
    bills.status !== "included" &&
    bills.status !== "not_applicable" &&
    (!payments.some((p) => p.kind === "bills") ||
      ["unknown", "unconfirmed", "unavailable"].includes(bills.status));

  function sum(rows: { amount: MonetaryValue }[], incomplete = false): MonetaryValue {
    // Missing-state precedence must not depend on the order supplied by the provider.
    if (incomplete || rows.some((row) => row.amount.status === "unknown")) return { status: "unknown" };
    let total = BigInt(0);
    for (const { amount } of rows) {
      if (amount.status !== "known") return { status: amount.status };
      total += BigInt(amount.value.minorUnits);
    }
    return { status: "known", value: moneyFromMinor(currency, total) };
  }

  return {
    sources: [...new Set(payments.map((p) => p.source))].sort(),
    upfront,
    cashRequiredByMoveIn: sum(upfront, unresolvedBills),
    refundableDeposits: sum(payments.filter((p) => p.kind === "deposit")),
    totalCost: sum(
      payments.filter((p) => p.kind !== "deposit"),
      unresolvedBills,
    ),
  };
}
