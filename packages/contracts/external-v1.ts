import { z } from "zod";

// Public wire types deliberately contain no database types or internal identifiers.
export const apiScope = z.enum(["rents:list", "rents:read"]);
export const apiPagination = z.strictObject({
  limit: z.string().regex(/^(?:[1-9]|1[0-9]|20)$/).default("10").transform(Number),
  after: z.uuid().optional(),
});
export const apiRentRequest = z.strictObject({ reference: z.uuid() });
export const apiRequestId = z.uuid();
export const apiError = z.strictObject({
  version: z.literal("v1"),
  error: z.enum(["invalid_request", "unauthorized", "forbidden", "not_found", "duplicate",
    "rate_limited", "concurrency_limit", "quota_exceeded", "unavailable"]),
});
export type ApiErrorCode = z.infer<typeof apiError>["error"];
export const apiEvidence = z.strictObject({
  source: z.string().min(1).max(100),
  observedAt: z.iso.datetime({ offset: true }),
  validUntil: z.iso.datetime({ offset: true }),
  attribution: z.string().trim().min(1).max(500),
  retentionSeconds: z.int().min(0).max(31536000),
  redistribution: z.literal(true),
  display: z.literal(true),
  commercialProcessing: z.literal(true),
});
const rent = z.strictObject({
  reference: z.uuid(), area: z.string().min(1).max(100), currency: z.literal("GBP"),
  basis: z.enum(["person", "room", "property"]),
  weeklyMinor: z.int().positive(), monthlyMinor: z.int().positive(), annualMinor: z.int().positive(),
  evidence: z.array(apiEvidence).min(1),
});
const envelope = { version: z.literal("v1"), requestId: apiRequestId, units: z.int().positive() };
export const apiRentPage = z.strictObject({ ...envelope, data: z.array(rent).max(20), next: z.uuid().nullable() });
export const apiRentResponse = z.strictObject({ ...envelope, data: rent });

