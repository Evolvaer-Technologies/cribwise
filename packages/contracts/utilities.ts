import { z } from "zod";
import { EvidenceTimeSchema } from "./evidence";
import { MoneySchema, RecurringExpenseSchema, type RecurringExpense } from "./financial";
import { convertPeriod, moneyFromMinor } from "./money";
import type { PassportFact } from "./property-passport";

export const utilityLabel = z.string().trim().min(1).max(80);
export const utilityMoney = MoneySchema.extend({ currency: z.literal("GBP") });
export const serviceContext = z
  .strictObject({
    source: utilityLabel,
    reference: utilityLabel,
    observedAt: EvidenceTimeSchema,
    expiresAt: EvidenceTimeSchema,
    precision: z.enum(["region", "postcode", "building", "dwelling"]),
  })
  .refine((x) => Date.parse(x.observedAt) < Date.parse(x.expiresAt));
export type ServiceContext = z.infer<typeof serviceContext>;
export const paymentStatus = z.enum(["separate", "included", "unknown"]);
export function encodeService(value: unknown) {
  const encoded = "KWU1:" + JSON.stringify(value);
  if (JSON.stringify(encoded).length > 1024) throw Error("Service projection exceeds Passport limit");
  return encoded;
}
export function readService<T>(
  fact: PassportFact,
  key: PassportFact["attribute"],
  schema: z.ZodType<T>,
) {
  if (fact.attribute !== key || typeof fact.value !== "string" || !fact.value.startsWith("KWU1:"))
    return null;
  try {
    return schema.parse(JSON.parse(fact.value.slice(5)));
  } catch {
    return null;
  }
}
export function currentService(fact: PassportFact, context: ServiceContext, at: string) {
  const time = Date.parse(at);
  return (
    fact.freshness === "current" &&
    (fact.expiresAt === null || time < Date.parse(fact.expiresAt)) &&
    Date.parse(fact.retrievedAt) <= time &&
    !["disputed", "withdrawn", "superseded"].includes(fact.verification) &&
    Date.parse(context.observedAt) <= time &&
    time < Date.parse(context.expiresAt)
  );
}
export type ServiceExpense = { key: string; expense: RecurringExpense };
export function serviceCosts(items: ServiceExpense[], coveredKeys: readonly string[] = []) {
  const byKey = new Map<string, RecurringExpense>();
  const conflicts = new Set<string>();
  for (const { key, expense } of items) {
    if (coveredKeys.includes(key)) continue;
    const row = RecurringExpenseSchema.parse(expense);
    if (row.amount.status !== "known" || row.amount.value.currency !== "GBP" || row.basis !== "property")
      continue;
    const previous = byKey.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(row)) conflicts.add(key);
    byKey.set(key, row);
  }
  const expenses = [...byKey].filter(([key]) => !conflicts.has(key)).map(([, e]) => e);
  const annual = expenses.length
    ? moneyFromMinor(
        "GBP",
        expenses.reduce(
          (sum, e) =>
            sum +
            (e.amount.status === "known"
              ? BigInt(convertPeriod(e.amount.value, e.period, "year").minorUnits)
              : BigInt(0)),
          BigInt(0),
        ),
      )
    : null;
  return {
    expenses,
    conflicts: [...conflicts],
    annual,
    monthly: annual ? convertPeriod(annual, "year", "month") : null,
  };
}
