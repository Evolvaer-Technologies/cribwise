import { z } from "zod";

export const proactiveEventVersion = "kw1607.1" as const;
export const supportedProactiveEventVersions = ["kw1601.1", proactiveEventVersion] as const;
const kw1607ChangeKeys = new Set([
  "monthlyDeltaMinor",
  "profileId",
  "scenarioId",
  "changedInputs",
  "changePercent",
  "calculationVersion",
  "previousCalculationVersion",
  "evidenceVersion",
  "previousEvidenceVersion",
  "topCandidate",
  "previousTopCandidate",
  "suitability",
  "previousSuitability",
  "constraintStatus",
  "previousConstraintStatus",
  "evidenceCoverage",
  "previousEvidenceCoverage",
  "explanation",
  "locationId",
  "latitude",
  "longitude",
  "journeyMinutes",
  "fareStatus",
  "timetableSource",
  "dataCadence",
  "serviceStatus",
  "routeStatus",
  "snapshotId",
]);

export const proactiveEventCategory = z.enum([
  "listing",
  "property",
  "evidence",
  "financial",
  "community",
  "location",
  "preference",
  "comparison",
  "transport",
]);

export const proactiveEventSubjectType = z.enum([
  "listing",
  "property",
  "evidence",
  "financial",
  "community",
  "location",
  "preference",
  "comparison",
  "transport",
]);

const changeKeys = [
  "previousAmountMinor",
  "currentAmountMinor",
  "monthlyDeltaMinor",
  "currency",
  "period",
  "previousAvailability",
  "currentAvailability",
  "validUntil",
  "area",
  "beds",
  "source",
  "published",
  "propertyLevel",
  "claimKey",
  "verification",
  "observedAt",
  "observedUntil",
  "status",
  "attribute",
  "kind",
  "canonicalKey",
  "confidence",
  "previousRevision",
  "currentRevision",
  "profileId",
  "scenarioId",
  "changedInputs",
  "changePercent",
  "calculationVersion",
  "previousCalculationVersion",
  "evidenceVersion",
  "previousEvidenceVersion",
  "topCandidate",
  "previousTopCandidate",
  "suitability",
  "previousSuitability",
  "constraintStatus",
  "previousConstraintStatus",
  "evidenceCoverage",
  "previousEvidenceCoverage",
  "explanation",
  "locationId",
  "latitude",
  "longitude",
  "journeyMinutes",
  "fareStatus",
  "timetableSource",
  "dataCadence",
  "serviceStatus",
  "routeStatus",
  "snapshotId",
] as const;

const scalar = z.union([
  z.string().max(200),
  z.number().safe(),
  z.boolean(),
  z.null(),
]);

export const proactiveEvent = z.strictObject({
  version: z.enum(supportedProactiveEventVersions),
  idempotencyKey: z.uuid(),
  category: proactiveEventCategory,
  subjectType: proactiveEventSubjectType,
  subjectId: z.string().trim().min(1).max(200),
  ownerId: z.uuid().nullable(),
  groupId: z.uuid().nullable(),
  propertyId: z.uuid().nullable(),
  previousVersion: z.string().max(160).nullable(),
  currentVersion: z.string().max(160).nullable(),
  changedFields: z.array(z.string().trim().min(1).max(64)).min(1).max(16),
  occurredAt: z.iso.datetime(),
  provenance: z.strictObject({
    sourceType: z.enum([
      "official",
      "listing",
      "community",
      "user_reported",
      "calculated",
      "provider",
      "unknown",
    ]),
    sourceId: z.uuid().nullable(),
    sourceRevision: z.string().max(160).nullable(),
    verification: z.enum([
      "unverified",
      "corroborated",
      "independently_verified",
      "confirmed",
      "disputed",
      "withdrawn",
      "unknown",
    ]),
    observedAt: z.iso.datetime().nullable(),
    validUntil: z.iso.datetime().nullable(),
  }),
  changes: z.record(z.string(), scalar).superRefine((value, context) => {
    for (const key of Object.keys(value)) {
      if (!(changeKeys as readonly string[]).includes(key)) {
        context.addIssue({ code: "custom", message: `Unsupported change field: ${key}` });
      }
    }
  }),
}).superRefine((event, context) => {
  if (event.version === "kw1601.1" &&
      (event.category === "transport" || Object.keys(event.changes).some(key => kw1607ChangeKeys.has(key)))) {
    context.addIssue({ code: "custom", message: "Use kw1607.1 for personalized monitoring events." });
  }
  if (event.category === "transport" && event.subjectType !== "transport") {
    context.addIssue({ code: "custom", message: "Transport events must use the transport subject type." });
  }
});

export type ProactiveEvent = z.infer<typeof proactiveEvent>;
