import { z } from "zod";

export const livingVersion = "kw2101.1";
const date = z.iso.date();
const instant = z.iso.datetime({ offset: true });
const minor = z.int().min(1).max(99999999999);
export const privateTenancy = z.strictObject({ start: date, end: date.nullable(), renewal: date.nullable() })
  .refine(t => (!t.end || t.end >= t.start) &&
    (!t.renewal || (t.renewal >= t.start && (!t.end || t.renewal <= t.end))));
export const residenceMember = z.strictObject({ id: z.uuid(), name: z.string().min(1).max(60) });
export const privateResidence = z.strictObject({
  id: z.uuid(), name: z.string().min(1).max(100), currency: z.literal("GBP"),
  closedAt: instant.nullable().optional(),
  role: z.enum(["owner","member"]), memberId: z.uuid(),
  tenancy: privateTenancy.nullable(), members: z.array(residenceMember).min(1).max(20),
}).refine(h => (h.role === "owner") === !!h.tenancy && h.members.some(m => m.id === h.memberId));
export const livingObservation = z.strictObject({
  utility: z.enum(["electricity","gas","water"]), start: date, end: date,
  quantity: z.string().regex(/^[0-9]{1,9}(\.[0-9]{1,6})?$/), unit: z.enum(["kWh","m3","litres"]),
  source: z.enum(["bill","meter","estimate"]), recordedAt: instant,
}).refine(o => o.end >= o.start && (o.utility === "electricity" ? o.unit === "kWh"
  : o.utility === "gas" ? o.unit !== "litres" : o.unit !== "kWh"));
export const livingExpense = z.strictObject({
  id: z.uuid(), series: z.uuid(), label: z.string().min(1).max(100),
  category: z.enum(["rent","utility","household"]), amountMinor: minor,
  frequency: z.enum(["once","weekly","monthly","yearly"]), due: date, until: date,
  observation: livingObservation.nullable(),
  shares: z.array(z.strictObject({
    id: z.uuid(), memberId: z.uuid(), name: z.string(), amountMinor: minor, accepted: z.boolean(),
    contributions: z.array(z.strictObject({ id: z.uuid(), amountMinor: minor, recordedAt: instant })),
  })).min(1).max(20),
});
export type PrivateResidence = z.infer<typeof privateResidence>;
export type LivingExpense = z.infer<typeof livingExpense>;

// Parse decimal text directly. Never round fractions of a penny.
export function livingPence(input: string) {
  const parts = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!parts) throw Error("Enter pounds with up to two decimal places.");
  const value = Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"));
  if (value < 1) throw Error("Amounts must be positive.");
  return value;
}
