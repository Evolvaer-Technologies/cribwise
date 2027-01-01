import { z } from "zod";

export const analyticsDataRange = z.enum(["7d","30d","90d","365d"]);
export type AnalyticsDataRange = z.infer<typeof analyticsDataRange>;
export const analyticsScope = z.enum(["portfolio","property","status","category"]);
export type AnalyticsScope = z.infer<typeof analyticsScope>;
export const analyticsEventName = z.enum([
  "feed_exposure","qualified_status_view","media_completion","property_details",
  "save","comparison","group_share","enquiry","viewing_request","publication","withdrawal","expiration",
]);
export type AnalyticsEventName = z.infer<typeof analyticsEventName>;
export const professionalAnalyticsEvent = z.strictObject({
  version:z.literal(1),
  id:z.uuid(),
  name:analyticsEventName,
  accountId:z.string().min(1).max(160),
  listingId:z.uuid().nullable(),
  propertyId:z.uuid().nullable(),
  statusId:z.string().max(160).nullable(),
  occurredAt:z.iso.datetime(),
  dedupeKey:z.string().min(1).max(240),
  synthetic:z.literal(true),
});
export type ProfessionalAnalyticsEvent = z.infer<typeof professionalAnalyticsEvent>;
export const analyticsMetric = z.strictObject({
  key:z.string().min(1).max(80),
  label:z.string().min(1).max(120),
  total:z.number().int().nonnegative(),
  unique:z.number().int().nonnegative(),
  suppressed:z.boolean(),
});
export type AnalyticsMetric = z.infer<typeof analyticsMetric>;
export const analyticsTrendPoint = z.strictObject({
  date:z.iso.date(),
  total:z.number().int().nonnegative(),
  unique:z.number().int().nonnegative(),
});
export type AnalyticsTrendPoint = z.infer<typeof analyticsTrendPoint>;
export const analyticsProperty = z.strictObject({
  listingId:z.uuid(),
  name:z.string().min(1).max(160),
  area:z.string().min(1).max(160),
  category:z.string().min(1).max(80),
  activeStatuses:z.number().int().nonnegative(),
  metrics:z.array(analyticsMetric).max(30),
  trend:z.array(analyticsTrendPoint).max(365),
});
export type AnalyticsProperty = z.infer<typeof analyticsProperty>;
export const analyticsStatus = z.strictObject({
  id:z.uuid(),
  listingId:z.uuid(),
  category:z.enum([
    "New availability","Property walkthrough","Price reduction","Viewing opportunity",
    "Renovation update","Property feature","Future availability","Local area highlight","General update",
  ]),
  state:z.enum(["published","expired","withdrawn","restricted"]),
  publishedAt:z.iso.datetime(),
  expiresAt:z.iso.datetime().nullable(),
  mediaCompletion:z.number().min(0).max(100).nullable(),
  averageDurationSeconds:z.number().int().nonnegative().nullable(),
  metrics:z.array(analyticsMetric).max(30),
});
export type AnalyticsStatus = z.infer<typeof analyticsStatus>;
export const demandBucket = z.strictObject({
  label:z.string().min(1).max(160),
  value:z.number().int().nonnegative(),
  sampleSize:z.number().int().nonnegative(),
  suppressed:z.boolean(),
});
export type DemandBucket = z.infer<typeof demandBucket>;
export const demandIntelligence = z.strictObject({
  geography:z.array(demandBucket).max(30),
  propertyTypes:z.array(demandBucket).max(30),
  bedrooms:z.array(demandBucket).max(20),
  rentBands:z.array(demandBucket).max(30),
  availability:z.array(demandBucket).max(20),
  requirements:z.array(demandBucket).max(30),
  sampleSize:z.number().int().nonnegative(),
  minimumCohort:z.number().int().positive(),
  dateRange:z.object({from:z.iso.date(),to:z.iso.date()}),
  freshness:z.iso.datetime(),
  methodology:z.string().min(1).max(500),
});
export type DemandIntelligence = z.infer<typeof demandIntelligence>;
export const professionalAnalyticsReport = z.strictObject({
  range:analyticsDataRange,
  scope:analyticsScope,
  portfolioMetrics:z.array(analyticsMetric).max(30),
  trend:z.array(analyticsTrendPoint).max(365),
  properties:z.array(analyticsProperty).max(100),
  statuses:z.array(analyticsStatus).max(100),
  demand:demandIntelligence,
  generatedAt:z.iso.datetime(),
  synthetic:z.literal(true),
});
export type ProfessionalAnalyticsReport = z.infer<typeof professionalAnalyticsReport>;
