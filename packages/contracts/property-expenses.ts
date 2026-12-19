import { z } from "zod";
import { EntityIdSchema } from "./property";
import { RecurringPeriodSchema } from "./financial";
import {
  serviceContext,
  paymentStatus,
  utilityLabel,
  utilityMoney,
  currentService,
  readService,
  serviceCosts,
  type ServiceExpense,
  encodeService,
} from "./utilities";
import { waterCosts } from "./water";
import type { PassportFact } from "./property-passport";

export const chargeSchema = z.strictObject({
  id: EntityIdSchema,
  category: z.enum(["parking_permit", "parking", "communal_utilities", "service_charge", "other"]),
  label: utilityLabel,
  amount: utilityMoney.nullable(),
  period: RecurringPeriodSchema,
  payment: paymentStatus,
  liability: z.enum(["renter_confirmed", "landlord", "unconfirmed"]),
  includesWater: z.boolean(),
});
export const propertyExpensesSchema = serviceContext
  .safeExtend({
    charges: z.array(chargeSchema).min(1).max(10),
  })
  .refine(
    (v) => new Set(v.charges.map((c) => c.id)).size === v.charges.length,
    "Repeated charge identifier",
  );
export type PropertyExpenses = z.infer<typeof propertyExpensesSchema>;
// Keep the complete evidence record in storage. Compact the repeated charge fields
// for the existing 1024-character Passport scalar without truncating a bill.
export function encodeExpenses(input: PropertyExpenses) {
  const { charges, ...context } = propertyExpensesSchema.parse(input);
  return encodeService({
    ...context,
    rows: charges.map((c) => [
      c.id,
      c.category,
      c.label,
      c.amount?.minorUnits ?? null,
      c.period,
      c.payment,
      c.liability,
      c.includesWater,
    ]),
  });
}
const columns = chargeSchema.shape;
const compact = serviceContext
  .safeExtend({
    rows: z
      .array(
        z.tuple([
          columns.id,
          columns.category,
          columns.label,
          z.int().nonnegative().nullable(),
          columns.period,
          columns.payment,
          columns.liability,
          columns.includesWater,
        ]),
      )
      .max(10),
  })
  .transform(({ rows, ...context }) => ({
    ...context,
    charges: rows.map(([id, category, label, pence, period, payment, liability, includesWater]) => ({
      id,
      category,
      label,
      amount: pence === null ? null : { currency: "GBP" as const, minorUnits: pence },
      period,
      payment,
      liability,
      includesWater,
    })),
  }))
  .pipe(propertyExpensesSchema);
export const expenseFact = (fact: PassportFact) =>
  readService(fact, "recurring_expenses", z.union([propertyExpensesSchema, compact]));

export function passportServiceCosts(
  facts: readonly PassportFact[],
  at: string,
  coveredKeys: readonly string[] = [],
) {
  const items: ServiceExpense[] = [];
  const covered = new Set(coveredKeys);
  const unresolved = new Set<string>();
  for (const f of facts) {
    items.push(...waterCosts(f, at));
    const s = expenseFact(f);
    if (!s || !currentService(f, s, at) || s.precision === "postcode" || s.precision === "region")
      continue;
    for (const c of s.charges) {
      if (c.payment === "included" || c.liability === "landlord") {
        covered.add(c.id);
        if (c.includesWater) covered.add("water");
        continue;
      }
      if (
        f.source !== "personal" ||
        c.liability !== "renter_confirmed" ||
        c.payment !== "separate" ||
        !c.amount
      ) {
        unresolved.add(c.id);
        continue;
      }
      items.push({
        key: c.id,
        expense: {
          id: c.id,
          amount: { status: "known", value: c.amount },
          basis: "property",
          period: c.period,
          label: c.label,
          source: "confirmed",
        },
      });
      if (c.includesWater) covered.add("water");
    }
  }
  return { ...serviceCosts(items, [...covered]), unresolved: [...unresolved] };
}
