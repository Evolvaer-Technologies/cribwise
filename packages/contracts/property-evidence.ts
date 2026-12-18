import { z } from "zod";
import {
  DataOriginSchema,
  EntityIdSchema,
  fieldSchema,
  PropertyTargetSchema,
  NonBlankTextSchema as text,
} from "./property";

const confidence = fieldSchema(z.number().min(0).max(1));
const timestamp = z.iso.datetime({ offset: true });
const measurement = z
  .strictObject({
    amount: z.number(),
    unit: z.enum(["m", "km", "ft", "m2", "ft2", "minutes", "count", "percent", "dB", "kWh"]),
  })
  .refine(({ amount, unit }) => {
    if (unit === "dB") return true;
    if (amount < 0) return false;
    if (unit === "count") return Number.isSafeInteger(amount);
    return unit !== "percent" || amount <= 100;
  }, "Invalid measurement for unit");

export const PropertyAttributeSchema = z.strictObject({
  key: text,
  value: fieldSchema(z.union([text, z.boolean(), measurement])),
});
export type PropertyAttribute = z.infer<typeof PropertyAttributeSchema>;

const claim = {
  id: EntityIdSchema,
  target: PropertyTargetSchema,
  origin: DataOriginSchema,
};
export const PropertyEvidenceSchema = z.strictObject({
  ...claim,
  sourceType: z.enum(["listing", "community", "official", "personal", "other", "unknown"]),
  sourceReference: text,
  capturedAt: timestamp,
  verification: z.enum(["verified", "unverified", "disputed", "unknown"]),
  confidence,
  original: z.json(),
});
export type PropertyEvidence = z.infer<typeof PropertyEvidenceSchema>;

const evidenceIds = z.array(EntityIdSchema).min(1);
export const PropertyObservationSchema = z.strictObject({
  ...claim,
  observedAt: fieldSchema(timestamp),
  attribute: PropertyAttributeSchema,
  evidenceIds,
});
export type PropertyObservation = z.infer<typeof PropertyObservationSchema>;

export const PropertyInsightSchema = z.strictObject({
  ...claim,
  summary: text,
  generatedAt: timestamp,
  confidence,
  evidenceIds,
  observationIds: z.array(EntityIdSchema).optional(),
});
export type PropertyInsight = z.infer<typeof PropertyInsightSchema>;

export const PropertyMatchCandidateSchema = z
  .strictObject({
    id: EntityIdSchema,
    origin: DataOriginSchema,
    subject: PropertyTargetSchema,
    candidate: PropertyTargetSchema,
    confidence,
    reasons: z.array(text).min(1),
    evidenceIds,
  })
  .refine(
    ({ subject, candidate }) => subject.id !== candidate.id && subject.level === candidate.level,
    "Matches require distinct entities at the same level",
  );
export type PropertyMatchCandidate = z.infer<typeof PropertyMatchCandidateSchema>;
