import { z } from "zod";
import { MoneySchema } from "./financial";
import {
  DataOriginSchema,
  EntityIdSchema as id,
  fieldSchema,
  NonBlankTextSchema as text,
  PropertyTargetSchema,
} from "./property";

export const EvidenceTimeSchema = z.iso
  .datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)), "Invalid timestamp");
export const ObservationTimestampSchema = fieldSchema(EvidenceTimeSchema);
export type ObservationTimestamp = z.infer<typeof ObservationTimestampSchema>;

export const VerificationStatusSchema = z.enum([
  "unverified",
  "corroborated",
  "independently_verified",
  "disputed",
  "superseded",
  "withdrawn",
]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const ConfidenceScoreSchema = fieldSchema(z.number().min(0).max(1));
export const ConfidenceAssessmentSchema = z.strictObject({
  dimension: z.enum(["extraction", "matching", "claim", "calculation", "prediction"]),
  score: ConfidenceScoreSchema,
  method: text,
});
export type ConfidenceAssessment = z.infer<typeof ConfidenceAssessmentSchema>;

export const EvidenceVisibilitySchema = z.discriminatedUnion("scope", [
  z.strictObject({ scope: z.literal("public") }),
  z.strictObject({ scope: z.literal("private"), ownerId: id }),
  z.strictObject({ scope: z.literal("group_shared"), groupId: id }),
  z.strictObject({ scope: z.literal("restricted"), policyId: id }),
]);
export type EvidenceVisibility = z.infer<typeof EvidenceVisibilitySchema>;

export const EvidenceReferenceSchema = z.strictObject({ recordId: id, revision: z.int().positive() });
export type EvidenceReference = z.infer<typeof EvidenceReferenceSchema>;

export const EvidenceTargetSchema = z.union([
  PropertyTargetSchema,
  z.strictObject({ level: z.literal("geography"), id }),
]);

export const DerivationSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("calculation"), calculationVersion: text }),
  z.strictObject({ kind: z.literal("ai"), modelVersion: text }),
]);

export const EvidenceSourceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.enum(["official", "listing", "community", "personal", "other"]),
    reference: text,
  }),
  z.strictObject({ type: z.literal("calculation"), reference: text, calculationVersion: text }),
  z.strictObject({ type: z.literal("ai"), reference: text, modelVersion: text }),
]);
export type EvidenceSource = z.infer<typeof EvidenceSourceSchema>;

export const MeasurementSchema = z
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

export const EvidenceClaimSchema = z.strictObject({
  key: text,
  original: z.json(),
  normalised: fieldSchema(z.union([text, z.boolean(), MeasurementSchema, MoneySchema])),
});
export type EvidenceClaim = z.infer<typeof EvidenceClaimSchema>;

const validity = z
  .strictObject({ from: EvidenceTimeSchema, until: EvidenceTimeSchema })
  .refine((v) => Date.parse(v.from) < Date.parse(v.until), "Validity must have a positive duration");

const unique = (refs: EvidenceReference[]) => new Set(refs.map((r) => r.recordId)).size === refs.length;
const references = z.array(EvidenceReferenceSchema).refine(unique, "Duplicate evidence ID");
const dependencies = references.min(1);

export const EvidenceRecordSchema = z
  .strictObject({
    id,
    revision: z.int().positive(),
    origin: DataOriginSchema,
    source: EvidenceSourceSchema,
    target: EvidenceTargetSchema,
    targetMatch: z.enum(["confirmed", "unconfirmed", "rejected"]),
    claim: EvidenceClaimSchema,
    observedAt: ObservationTimestampSchema,
    retrievedAt: EvidenceTimeSchema,
    validity: fieldSchema(validity),
    verification: VerificationStatusSchema,
    confidence: ConfidenceAssessmentSchema,
    visibility: EvidenceVisibilitySchema,
    supporting: references,
    processingVersion: text,
    corrects: EvidenceReferenceSchema.optional(),
    supersedes: EvidenceReferenceSchema.optional(),
  })
  .superRefine((record, ctx) => {
    const { origin, visibility, source, supporting, observedAt } = record;
    function reject(message: string) {
      ctx.addIssue({ code: "custom", message });
    }
    if (origin === "user_private" && visibility.scope !== "private")
      reject("Private origin requires owner scope");
    if (origin === "user_shared" && visibility.scope !== "group_shared")
      reject("Shared origin requires group scope");
    if (source.type === "personal" && visibility.scope !== "private")
      reject("Personal source requires owner scope");
    const derived = source.type === "ai" || source.type === "calculation";
    if (derived !== (origin === "derived_intelligence")) reject("Inconsistent derived source");
    if (derived && !supporting.length) reject("Derived evidence requires inputs");
    if (supporting.some((r) => r.recordId === record.id)) reject("Self dependency");
    for (const relation of [record.corrects, record.supersedes]) {
      if (relation?.recordId === record.id && relation.revision >= record.revision)
        reject("Expected a prior revision");
    }
    if (observedAt.status === "known" && Date.parse(observedAt.value) > Date.parse(record.retrievedAt))
      reject("Observation follows retrieval");
  });
export type EvidenceRecord = z.infer<typeof EvidenceRecordSchema>;

export const ConflictResolutionSchema = z.strictObject({
  id,
  resolvedAt: EvidenceTimeSchema,
  resolvedBy: id,
  rationale: text,
  outcome: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("selected"), selected: EvidenceReferenceSchema }),
    z.strictObject({ kind: z.literal("inconclusive") }),
  ]),
});
export type ConflictResolution = z.infer<typeof ConflictResolutionSchema>;

export const EvidenceConflictSchema = z
  .strictObject({
    id,
    visibility: EvidenceVisibilitySchema,
    claims: references.min(2),
    identifiedAt: EvidenceTimeSchema,
    reason: text,
    resolution: ConflictResolutionSchema.optional(),
  })
  .superRefine(({ claims, identifiedAt, resolution }, ctx) => {
    if (!resolution) return;
    if (Date.parse(resolution.resolvedAt) < Date.parse(identifiedAt))
      ctx.addIssue({ code: "custom", message: "Resolution predates conflict" });
    const { outcome } = resolution;
    if (
      outcome.kind === "selected" &&
      !claims.some(
        (r) => r.recordId === outcome.selected.recordId && r.revision === outcome.selected.revision,
      )
    )
      ctx.addIssue({ code: "custom", message: "Selection outside conflict" });
  });
export type EvidenceConflict = z.infer<typeof EvidenceConflictSchema>;

export const DerivedInsightSchema = z
  .strictObject({
    id,
    target: EvidenceTargetSchema,
    visibility: EvidenceVisibilitySchema,
    summary: text,
    generatedAt: EvidenceTimeSchema,
    derivation: DerivationSchema,
    supporting: dependencies,
    confidence: ConfidenceAssessmentSchema,
  })
  .refine((insight) => !insight.supporting.some((r) => r.recordId === insight.id), "Self dependency");
export type DerivedInsight = z.infer<typeof DerivedInsightSchema>;
