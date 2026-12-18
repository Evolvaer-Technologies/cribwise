import { z } from "zod";
import {
  DataOriginSchema,
  EntityIdSchema,
  fieldSchema,
  PropertyTargetSchema,
  NonBlankTextSchema as text,
} from "./property";

import {
  MeasurementSchema,
  ConfidenceScoreSchema as confidence,
  EvidenceTimeSchema as timestamp,
} from "./evidence";
export const PropertyAttributeSchema = z.strictObject({
  key: text,
  value: fieldSchema(z.union([text, z.boolean(), MeasurementSchema])),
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
