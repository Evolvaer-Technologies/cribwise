import { z } from "zod";
import {
  serviceContext,
  utilityLabel,
  utilityMoney,
  paymentStatus,
  currentService,
  readService,
  type ServiceExpense,
} from "./utilities";
import { convertPeriod, moneyFromMinor } from "./money";
import type { PassportFact } from "./property-passport";

const supplier = z.strictObject({
  name: utilityLabel,
  annualFixed: utilityMoney.nullable(),
  pencePerM3: z
    .string()
    .regex(/^\d{1,6}(\.\d{1,4})?$/)
    .nullable(),
  annualLitres: z.int().nonnegative().nullable(),
});
export const waterSchema = serviceContext
  .safeExtend({
    region: utilityLabel,
    water: supplier.nullable(),
    wastewater: supplier.nullable(),
    meter: z.enum(["metered", "unmetered", "unknown"]),
    meterBasis: z.enum(["property_confirmed", "regional_assumption", "unknown"]),
    payment: paymentStatus,
    reportedBill: z.strictObject({ amount: utilityMoney, period: z.enum(["month", "year"]) }).optional(),
  })
  .refine(
    (s) =>
      s.meterBasis !== "property_confirmed" ||
      (["building", "dwelling"].includes(s.precision) && s.meter !== "unknown"),
  );
export type WaterData = z.infer<typeof waterSchema>;
export function waterEstimate(input: WaterData) {
  const data = waterSchema.parse(input);
  if (data.reportedBill) {
    const annual = convertPeriod(data.reportedBill.amount, data.reportedBill.period, "year");
    return { annual, monthly: convertPeriod(annual, "year", "month"), basis: "Resident-reported bill" };
  }
  if (data.meter === "unknown" || data.meterBasis === "unknown") return null;
  // 10,000 rate units per penny and 1,000 litres per cubic metre.
  const denominator = BigInt(10000000);
  let total = BigInt(0);
  for (const service of [data.water, data.wastewater]) {
    if (!service?.annualFixed) return null;
    total += BigInt(service.annualFixed.minorUnits) * denominator;
    if (data.meter === "metered") {
      if (service.annualLitres === null || service.pencePerM3 === null) return null;
      const [whole, part = ""] = service.pencePerM3.split(".");
      total += BigInt(whole + part.padEnd(4, "0")) * BigInt(service.annualLitres);
    }
  }
  const annual = moneyFromMinor("GBP", (total + denominator / BigInt(2)) / denominator);
  return { annual, monthly: convertPeriod(annual, "year", "month"), basis: "Tariff estimate" };
}
export const waterFact = (f: PassportFact) => readService(f, "water", waterSchema);
export function waterCosts(f: PassportFact, at: string): ServiceExpense[] {
  const s = waterFact(f);
  if (
    !s ||
    !currentService(f, s, at) ||
    s.payment !== "separate" ||
    s.reportedBill ||
    s.meterBasis !== "property_confirmed"
  )
    return [];
  const price = waterEstimate(s);
  return price
    ? [
        {
          key: "water",
          expense: {
            id: f.id,
            label: "Water and wastewater",
            period: "year",
            basis: "property",
            source: "estimated",
            amount: { status: "known", value: price.annual },
          },
        },
      ]
    : [];
}
