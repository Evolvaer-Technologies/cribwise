import { z } from "zod";
import { EntityIdSchema, fieldSchema, NonBlankTextSchema } from "./property";

export const CurrencySchema = z.string().regex(/^[A-Z]{3}$/);
export const MoneySchema = z.strictObject({
  currency: CurrencySchema,
  minorUnits: z.int().nonnegative(),
});
export type Money = z.infer<typeof MoneySchema>;
export const MonetaryValueSchema = fieldSchema(MoneySchema);
export type MonetaryValue = z.infer<typeof MonetaryValueSchema>;

export const PricePeriodSchema = z.enum(["week", "month", "year", "contract"]);
export type PricePeriod = z.infer<typeof PricePeriodSchema>;
export const RecurringPeriodSchema = PricePeriodSchema.exclude(["contract"]);
export type RecurringPeriod = z.infer<typeof RecurringPeriodSchema>;
export const PriceBasisSchema = z.enum(["person", "room", "property", "unknown"]);
export type PriceBasis = z.infer<typeof PriceBasisSchema>;
export const ExpenseSourceSchema = z.enum(["advertised", "estimated", "user_reported", "confirmed"]);
export type ExpenseSource = z.infer<typeof ExpenseSourceSchema>;

export const BillsSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.enum([
      "included",
      "excluded",
      "partial",
      "unconfirmed",
      "unknown",
      "unavailable",
      "not_applicable",
    ]),
  }),
  z.strictObject({ status: z.literal("capped"), cap: MonetaryValueSchema, period: PricePeriodSchema }),
]);
export type Bills = z.infer<typeof BillsSchema>;

const rate = {
  amount: MonetaryValueSchema,
  basis: PriceBasisSchema,
  source: ExpenseSourceSchema,
};
export const RentalPriceSchema = z.strictObject({
  ...rate,
  period: PricePeriodSchema,
  bills: BillsSchema,
});
export type RentalPrice = z.infer<typeof RentalPriceSchema>;

const date = z.iso.date();
export const TenancyDurationSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("fixed"), start: date, endExclusive: date }),
    z.strictObject({ kind: z.literal("periodic"), start: date, renewal: RecurringPeriodSchema }),
  ])
  .refine((term) => term.kind === "periodic" || term.start < term.endExclusive, "Invalid tenancy dates");
export type TenancyDuration = z.infer<typeof TenancyDurationSchema>;

const expense = { ...rate, id: EntityIdSchema, label: NonBlankTextSchema };
export const RecurringExpenseSchema = z.strictObject({ ...expense, period: RecurringPeriodSchema });
export type RecurringExpense = z.infer<typeof RecurringExpenseSchema>;
export const OneOffExpenseSchema = z.strictObject({
  ...expense,
  dueOn: date,
  kind: z.literal("expense"),
});
export type OneOffExpense = z.infer<typeof OneOffExpenseSchema>;
export const RefundableDepositSchema = z.strictObject({
  ...expense,
  dueOn: date,
  kind: z.literal("deposit"),
});
export type RefundableDeposit = z.infer<typeof RefundableDepositSchema>;

// An upfront payment references an existing schedule entry. It is never an extra expense.
export const UpfrontPaymentSchema = z.strictObject({
  paymentId: EntityIdSchema,
  dueOn: date,
  amount: MonetaryValueSchema,
  kind: z.enum(["rent", "bills", "expense", "deposit"]),
});
export type UpfrontPayment = z.infer<typeof UpfrontPaymentSchema>;

export const HouseholdContributionSchema = z.strictObject({
  memberId: EntityIdSchema,
  amount: MoneySchema,
});
export type HouseholdContribution = z.infer<typeof HouseholdContributionSchema>;

export const CostRangeSchema = z
  .strictObject({ low: MoneySchema, high: MoneySchema })
  .refine(
    ({ low, high }) => low.currency === high.currency && low.minorUnits <= high.minorUnits,
    "Range requires ordered amounts in one currency",
  );
export type CostRange = z.infer<typeof CostRangeSchema>;

export const CostEstimateSchema = z
  .strictObject({
    ...rate,
    period: PricePeriodSchema,
    range: fieldSchema(CostRangeSchema).optional(),
  })
  .refine(({ amount, range }) => {
    if (amount.status !== "known" || range?.status !== "known") return true;
    const { low, high } = range.value;
    return (
      amount.value.currency === low.currency &&
      amount.value.minorUnits >= low.minorUnits &&
      amount.value.minorUnits <= high.minorUnits
    );
  }, "Estimate must lie within its range");
export type CostEstimate = z.infer<typeof CostEstimateSchema>;
