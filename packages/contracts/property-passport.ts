import { z } from "zod";
import {
  EntityIdSchema as id,
  OccupancyArrangementSchema,
  PropertyTypeSchema,
  PropertyTargetSchema,
} from "./property";
import {
  EvidenceTimeSchema as timestamp,
  MeasurementSchema,
  VerificationStatusSchema,
} from "./evidence";
import {
  CurrencySchema,
  MoneySchema,
  PriceBasisSchema,
  PricePeriodSchema,
  ExpenseSourceSchema,
} from "./financial";
import { ObservationCategorySchema } from "./property-timeline";

export const PassportFieldSchema = ObservationCategorySchema.or(
  z.enum(["bedrooms", "bathrooms", "floor_area", "identity", "physical_type", "occupancy", "community"]),
);
export const PassportSectionSchema = z.enum([
  "overview",
  "passport",
  "identity",
  "history",
  "offers",
  "evidence",
  "insights",
]);
export type PassportSection = z.infer<typeof PassportSectionSchema>;
export const CorrectionSchema = z.strictObject({
  attribute: PassportFieldSchema,
  note: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .refine((x) => !x.includes("\0")),
});
export const CorrectionReceiptSchema = z.strictObject({
  submissionId: id,
  status: z.literal("pending"),
});
const reference = z.strictObject({ id, revision: z.int().positive() });
const historical = reference.extend({
  attribute: PassportFieldSchema,
  observedAt: timestamp.nullable(),
  retrievedAt: timestamp,
});
export const PassportFactSchema = historical
  .extend({
    effectiveFrom: timestamp.nullable(),
    status: z.enum(["known", "unknown", "unavailable", "not_applicable"]),
    source: z.enum(["official", "listing", "community", "personal", "other", "calculation", "ai"]),
    value: z
      .union([z.string().max(1024), z.number(), z.boolean(), MeasurementSchema, MoneySchema])
      .nullable(),
    verification: VerificationStatusSchema.exclude(["withdrawn"]),
    freshness: z.enum(["current", "stale", "unknown"]),
    expiresAt: timestamp.nullable(),
    confidence: z.number().min(0).max(1).nullable(),
    dimension: z.enum(["extraction", "matching", "claim", "calculation", "prediction"]).nullable(),
  })
  .refine((f) => (f.status === "known") === (f.value !== null));
export const PassportOfferSchema = z
  .strictObject({
    verification: z.literal("unverified"),
    confidence: z.null(),
    freshness: z.enum(["unknown", "current"]),
    id,
    offerType: z.enum([
      "whole_property",
      "whole_unit",
      "private_room",
      "shared_room",
      "other",
      "unknown",
    ]),
    source: ExpenseSourceSchema,
    priceStatus: z.enum(["known", "unknown", "unavailable", "not_applicable"]),
    minorUnits: z.int().nonnegative().nullable(),
    currency: CurrencySchema.nullable(),
    period: PricePeriodSchema.nullable(),
    basis: PriceBasisSchema,
    bills: z.enum([
      "included",
      "excluded",
      "partial",
      "capped",
      "unconfirmed",
      "unknown",
      "unavailable",
      "not_applicable",
    ]),
    expiresAt: timestamp.nullable(),
  })
  .refine((o) =>
    o.priceStatus === "known"
      ? o.minorUnits !== null && o.period !== null && o.currency !== null
      : o.minorUnits === null,
  );
export const PassportInsightSchema = z.strictObject({
  confidence: z.number().min(0).max(1).nullable(),
  id,
  kind: z.enum(["calculation", "ai"]),
  summary: z.string().max(1000),
  generatedAt: timestamp,
  version: z.string(),
  evidence: z.array(reference).min(1),
});
export const PassportIdentitySchema = PropertyTargetSchema.extend({
  source: z.literal("canonical_record"),
  verification: z.literal("unverified"),
  freshness: z.literal("unknown"),
  confidence: z.null(),
  physicalType: PropertyTypeSchema.or(z.literal("room")),
  occupancy: OccupancyArrangementSchema,
});
export const PassportSections = {
  characteristics: [
    "physical_type",
    "occupancy",
    "bedrooms",
    "bathrooms",
    "floor_area",
    "property_condition",
    "maintenance",
    "availability",
  ],
  energy: ["epc", "heating", "insulation"],
  councilTax: ["council_tax"],
  utilities: ["utility_expenses", "water", "recurring_expenses"],
  connectivity: ["broadband", "mobile"],
  community: ["community", "neighbourhood"],
  rent: ["rental_price"],
} as const;
const section = z.enum([
  "characteristics",
  "energy",
  "councilTax",
  "utilities",
  "connectivity",
  "community",
  "rent",
  "offers",
  "history",
  "evidence",
  "insights",
]);
export const PropertyPassportSchema = z.strictObject({
  identity: PassportIdentitySchema,
  canonicalId: id,
  section: PassportSectionSchema,
  facts: z.array(PassportFactSchema),
  offers: z.array(PassportOfferSchema),
  history: z.array(historical),
  insights: z.array(PassportInsightSchema),
  missing: z.array(section),
  nextOffset: z.int().nonnegative().nullable(),
  moreOffers: z.boolean(),
  moreInsights: z.boolean(),
});
export type PropertyPassport = z.infer<typeof PropertyPassportSchema>;
export type PassportFact = z.infer<typeof PassportFactSchema>;
export type PropertyCorrection = z.infer<typeof CorrectionSchema>;
