import { z } from "zod";
import { EntityIdSchema, PropertyTargetSchema } from "./property";
import {
  EvidenceRecordSchema,
  EvidenceReferenceSchema,
  EvidenceTimeSchema,
  EvidenceVisibilitySchema,
  VerificationStatusSchema,
  MeasurementSchema,
} from "./evidence";
import { MoneySchema, PriceBasisSchema, PricePeriodSchema } from "./financial";

export const ObservationCategorySchema = z.enum([
  "rental_price",
  "availability",
  "epc",
  "heating",
  "insulation",
  "council_tax",
  "utility_expenses",
  "water",
  "mobile",
  "recurring_expenses",
  "broadband",
  "property_condition",
  "maintenance",
  "neighbourhood",
]);
export type ObservationCategory = z.infer<typeof ObservationCategorySchema>;
const pricing = z.strictObject({
  kind: z.literal("advertised"),
  period: PricePeriodSchema,
  basis: PriceBasisSchema,
});
const partition = z.strictObject({
  scopeId: EntityIdSchema,
  target: PropertyTargetSchema,
  visibility: EvidenceVisibilitySchema,
  category: ObservationCategorySchema,
});
export const TimelineQuerySchema = partition.extend({
  claimKey: z.string().optional(),
  at: EvidenceTimeSchema,
  knownAt: EvidenceTimeSchema,
  staleBefore: EvidenceTimeSchema.optional(),
});
export type TimelineQuery = z.infer<typeof TimelineQuerySchema>;

export const TemporalObservationSchema = z
  .strictObject({
    scopeId: EntityIdSchema,
    sourceId: EntityIdSchema,
    category: ObservationCategorySchema,
    evidence: EvidenceRecordSchema,
    pricing: pricing.optional(),
    effectiveFrom: EvidenceTimeSchema.optional(),
    expiresAt: EvidenceTimeSchema.optional(),
    retainUntil: EvidenceTimeSchema.optional(),
  })
  .refine(
    ({ effectiveFrom, expiresAt, evidence }) =>
      (!(effectiveFrom || expiresAt) || evidence.validity.status !== "known") &&
      (!effectiveFrom || !expiresAt || Date.parse(effectiveFrom) < Date.parse(expiresAt)),
    "Use a single, ordered validity interval",
  )
  .refine(
    ({ evidence: e, pricing: p, category }) =>
      e.origin !== "demo" &&
      e.origin !== "derived_intelligence" &&
      (!p ||
        (category === "rental_price" &&
          e.source.type === "listing" &&
          e.claim.normalised.status === "known" &&
          MoneySchema.safeParse(e.claim.normalised.value).success)),
    "Expected primary evidence and explicit listing money for advertised rent",
  );
export type TemporalObservation = z.infer<typeof TemporalObservationSchema>;

const value = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("known"),
    value: z.union([z.string(), z.boolean(), MeasurementSchema, MoneySchema]),
  }),
  z.strictObject({ status: z.enum(["unknown", "unavailable", "not_applicable"]) }),
]);
export const TimelineEntrySchema = z.strictObject({
  reference: EvidenceReferenceSchema,
  sourceId: EntityIdSchema,
  key: z.string(),
  value,
  observedAt: EvidenceTimeSchema.nullable(),
  retrievedAt: EvidenceTimeSchema,
  effectiveFrom: EvidenceTimeSchema.nullable(),
  expiresAt: EvidenceTimeSchema.nullable(),
  verification: VerificationStatusSchema,
  pricing: pricing.optional(),
  corrects: EvidenceReferenceSchema.optional(),
  supersedes: EvidenceReferenceSchema.optional(),
});
export type TimelineEntry = z.infer<typeof TimelineEntrySchema>;
const entries = z.array(TimelineEntrySchema);
export const PropertyTimelineSchema = z.strictObject({
  query: TimelineQuerySchema,
  history: entries,
  validAt: entries,
  stale: entries,
  latest: TimelineEntrySchema.nullable(),
  latestIndependentlyVerified: TimelineEntrySchema.nullable(),
  withdrawn: z.array(
    z.strictObject({ reference: EvidenceReferenceSchema, retrievedAt: EvidenceTimeSchema }),
  ),
  conflicts: z.array(z.array(EvidenceReferenceSchema).min(2)),
  documentedChanges: z.array(
    z.strictObject({ from: EvidenceReferenceSchema, to: EvidenceReferenceSchema }),
  ),
  advertisedRentTrends: z.array(
    z.strictObject({
      key: z.string(),
      pricing,
      currency: MoneySchema.shape.currency,
      points: z.array(
        z.strictObject({
          reference: EvidenceReferenceSchema,
          observedAt: EvidenceTimeSchema,
          minorUnits: z.int().nonnegative(),
        }),
      ),
    }),
  ),
});
export type PropertyTimeline = z.infer<typeof PropertyTimelineSchema>;
