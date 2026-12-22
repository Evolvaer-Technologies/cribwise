import { z } from "zod";
import { CurrencySchema } from "./financial";

export const jurisdictionCode = z.string().regex(/^[A-Z]{2}(?:-[A-Z0-9]{1,3})?$/);
export const marketCapability = z.enum([
  "rent",
  "identity",
  "energy",
  "charges",
  "transport",
  "tenancy",
  "commerce",
]);
export type MarketCapability = z.infer<typeof marketCapability>;
export const capabilityStatus = z.enum(["available", "limited", "unavailable"]);
// Assessment records document a decision. No caller-supplied record can register a market.
const reference = z.string().trim().min(1).max(240);
export const feasibilityAssessment = z
  .strictObject({
    jurisdiction: jurisdictionCode,
    decision: z.enum(["pending", "rejected", "approved"]),
    reviewedAt: z.iso.datetime({ offset: true }),
    reviewer: reference,
    coverageReview: reference,
    licensingReview: reference,
    commercialReview: reference,
    complianceReview: reference,
    approvedCapabilities: z.array(marketCapability).max(marketCapability.options.length),
  })
  .refine(
    (record) =>
      (record.decision === "approved") === record.approvedCapabilities.length > 0 &&
      new Set(record.approvedCapabilities).size === record.approvedCapabilities.length,
  );
export const marketContract = z.strictObject({
  version: z.literal(1),
  jurisdiction: jurisdictionCode,
  assessment: z.enum(["existing", "pending", "approved", "rejected"]),
  capabilities: z.record(marketCapability, capabilityStatus),
});
export type MarketResult<T> =
  | { status: "available"; value: T }
  | { status: "limited"; value: T; reason: string }
  | { status: "unavailable"; reason: string };

export const addressPart = z.enum([
  "unitIdentifier",
  "buildingName",
  "buildingNumber",
  "street",
  "locality",
  "region",
  "postcode",
  "country",
]);
export const addressLayout = z
  .strictObject({
    lines: z.array(z.array(addressPart).min(1).max(8)).min(1).max(8),
    required: z.array(addressPart).max(8),
  })
  .refine(({ lines, required }) => {
    const parts = lines.flat();
    return new Set(parts).size === parts.length && required.every((key) => parts.includes(key));
  });
export const rentPeriod = z.enum(["day", "week", "fortnight", "month", "quarter", "year"]);
export type RentPeriod = z.infer<typeof rentPeriod>;
export const rentSchedule = z.partialRecord(rentPeriod, z.int().positive().max(366));
export const regionalFormat = z.strictObject({
  locale: z
    .string()
    .min(2)
    .max(64)
    .refine((value) => {
      try {
        return Intl.NumberFormat.supportedLocalesOf(value).length === 1;
      } catch {
        return false;
      }
    }),
  currency: CurrencySchema,
  digits: z.int().min(0).max(6),
  address: addressLayout,
  distance: z.enum(["m", "km", "ft"]),
  area: z.enum(["m2", "ft2"]),
  periods: rentSchedule,
});
export type RegionalFormat = z.infer<typeof regionalFormat>;
