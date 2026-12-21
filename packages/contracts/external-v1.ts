import { z } from "zod";

// Public wire types deliberately contain no database types or internal identifiers.
export const apiScope = z.enum(["rents:list", "rents:read", "properties:read", "locations:read", "community:read", "true-cost:read", "decisions:read"]);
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
const envelope = { version: z.literal("v1"), requestId: apiRequestId, units: z.int().nonnegative() };
export const apiRentPage = z.strictObject({ ...envelope, data: z.array(rent).max(20), next: z.uuid().nullable() });
export const apiRentResponse = z.strictObject({ ...envelope, data: rent });

export const productNames = ["properties", "locations", "community", "true-cost", "decisions"] as const;
export type ProductName = typeof productNames[number];
const pence = z.int().min(0).max(100000000);
export const costAssumptions = z.strictObject({
  monthlyExtrasMinor: pence,
  lowMinor: pence,
  highMinor: pence,
}).refine(v => v.lowMinor <= v.monthlyExtrasMinor && v.monthlyExtrasMinor <= v.highMinor);
export const decisionPreferences = z.strictObject({
  maxMonthlyRentMinor: pence,
  minimumBedrooms: z.int().min(1).max(1000),
  garden: z.enum(["required", "preferred", "irrelevant"]),
});
export const approvedFacts = {
  properties: z.strictObject({ bedrooms: z.int().min(1).max(1000), garden: z.boolean() }),
  locations: z.strictObject({ stepFree: z.boolean().nullable(), stationWalkMinutes: z.int().min(0).max(1440).nullable(),
    amenitiesWalkMinutes: z.int().min(0).max(1440).nullable() }),
  community: z.strictObject({ quietPercent: z.int().min(0).max(100).multipleOf(10) }),
};
const identity = rent.pick({ reference: true, area: true, evidence: true });
const baseRent = identity.extend({ basis: rent.shape.basis, currency: z.literal("GBP") });
const limitations = z.array(z.string().min(1)).min(1);
export const productOutputs = {
  properties: identity.extend(approvedFacts.properties.shape),
  locations: identity.extend({ ...approvedFacts.locations.shape, limitations }),
  community: identity.extend({ ...approvedFacts.community.shape, limitations }),
  "true-cost": baseRent.extend({ lowMinor: z.int(), monthlyMinor: z.int(), highMinor: z.int(), limitations }),
  decisions: baseRent.extend({ eligible: z.boolean(), unmet: z.array(z.enum(["budget","bedrooms","garden"])),
    preferredGardenMet: z.boolean().nullable(), monthlyRentMinor: z.int(), limitations }),
};
export function productResponse(name: ProductName) {
  return z.strictObject({ ...envelope, data: productOutputs[name] });
}
