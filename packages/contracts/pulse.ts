import { z } from "zod";
import type { HousingIntent } from "./housing-intent";

export const pulseLimits = { items:5, seconds:60, height:720, days:7, active:3, daily:8, cooldownMinutes:30, bytes:64*1024*1024 };
export const pulseCategories = {
  "New availability": ["Available from", "date"],
  "Property walkthrough": ["Rooms shown", "text"],
  "Price reduction": ["Proposed weekly rent (£)", "number"],
  "Viewing opportunity": ["Viewing deadline", "datetime-local"],
  "Renovation update": ["Work completed", "text"],
  "Property feature": ["Feature shown", "text"],
  "Future availability": ["Expected move-in", "date"],
  "Local area highlight": ["Nearby place", "text"],
  "General update": ["Update headline", "text"],
} as const;
export type PulseCategory = keyof typeof pulseCategories;
export const pulseStates = ["draft","processing","scheduled","published","failed","expired","withdrawn","restricted","archived"] as const;
export type PulseState = typeof pulseStates[number];
export type PulseEligibility = {
  claim: "verified" | "pending" | "rejected" | "revoked" | "missing";
  authority: "owner" | "agent" | "unknown" | "revoked";
  availability: "available" | "occupied" | "unknown";
};
export type PulseAudience =
  | {state:"example"; counts:Record<"strong"|"flexible"|"exploratory",number>; goal:HousingIntent["goal"]}
  | {state:"insufficient"|"none"|"unavailable"};
const asset = z.object({ id:z.string().max(64), alt:z.string().max(250), overlay:z.string().max(80) });
export const pulseMedia = z.discriminatedUnion("kind", [
  asset.extend({kind:z.literal("photo"), zoom:z.number().min(1).max(3), x:z.number().min(0).max(100), y:z.number().min(0).max(100)}),
  asset.extend({kind:z.literal("video"), duration:z.number().positive(), start:z.number().nonnegative(),
    end:z.number().positive(), muted:z.boolean(), poster:z.number().nonnegative()}),
]);
export type PulseMedia = z.infer<typeof pulseMedia>;
export const pulseDraft = z.object({
  id:z.uuid(), listingId:z.string(), category:z.enum(Object.keys(pulseCategories) as [PulseCategory]),
  detail:z.string().max(140), caption:z.string().max(500), tags:z.string().max(120),
  media:z.array(pulseMedia).max(pulseLimits.items), cover:z.string(), schedule:z.string(), until:z.string(),
  copyOf:z.string().optional(),
});
export type PulseDraft = z.infer<typeof pulseDraft>;
export const pulseRecord = pulseDraft.extend({
  state:z.enum(pulseStates), created:z.number(), start:z.number(), expires:z.number(),
  moderation:z.enum(["clear","reported","restricted","appealed"]),
  reason:z.string(), history:z.array(z.object({state:z.enum(pulseStates), at:z.number()})),
});
export type PulseRecord = z.infer<typeof pulseRecord>;
export type PulseChange = {kind:"temporary"} | {kind:"price"; weeklyMinor:number; confirmed:boolean}
  | {kind:"availability"; date:string; confirmed:boolean};
export type PulseRequest = { draft:PulseDraft; change:PulseChange; rights:boolean; reviewed:boolean };
export type PulseError = { code:"permission"|"invalid"|"limit"|"storage"|"offline"; message:string };
export type PulseAction = "withdraw"|"delete"|"archive"|"appeal";
export interface PulseService {
  list(): PulseRecord[];
  save(draft:PulseDraft): PulseRecord[];
  publish(input:PulseRequest, scenario:"success"|"failure"|"report"|"restrict"): PulseRecord[];
  manage(id:string, action:PulseAction): PulseRecord[];
}

export const pulseMediaUploadRequest = z.strictObject({
  statusId:z.uuid(),
  mediaId:z.uuid(),
  kind:z.enum(["photo","video"]),
  mime:z.enum(["image/jpeg","image/png","image/webp","image/avif","video/mp4","video/webm","video/quicktime"]),
  size:z.number().int().min(1).max(pulseLimits.bytes),
  alt:z.string().min(1).max(250),
  overlay:z.string().max(80).optional(),
  zoom:z.number().min(1).max(3).optional(),
  x:z.number().min(0).max(100).optional(),
  y:z.number().min(0).max(100).optional(),
  duration:z.number().positive().optional(),
  start:z.number().nonnegative().optional(),
  end:z.number().positive().optional(),
  poster:z.number().nonnegative().optional(),
  muted:z.boolean().optional(),
  isCover:z.boolean().optional(),
});
export type PulseMediaUploadRequest = z.infer<typeof pulseMediaUploadRequest>;
export const pulseMediaUploadResponse = z.strictObject({
  bucket:z.literal("pulse-status-media"),
  objectKey:z.string().min(1).max(500),
  path:z.string().min(1).max(500),
  token:z.string().min(1).max(500),
  signedUrl:z.string().url(),
});
export type PulseMediaUploadResponse = z.infer<typeof pulseMediaUploadResponse>;
export const pulseMediaConfirmRequest = z.strictObject({
  statusId:z.uuid(),
  mediaId:z.uuid(),
  objectKey:z.string().min(1).max(500),
  sha256:z.string().regex(/^[0-9a-f]{64}$/),
  mime:z.enum(["image/jpeg","image/png","image/webp","image/avif","video/mp4","video/webm","video/quicktime"]),
  size:z.number().int().min(1).max(pulseLimits.bytes),
  duration:z.number().positive().optional(),
});
export type PulseMediaConfirmRequest = z.infer<typeof pulseMediaConfirmRequest>;

export const publicPulseState = ["active","expired","withdrawn","restricted","unavailable"] as const;
export type PublicPulseState = typeof publicPulseState[number];
export const publicPulseStatus = z.strictObject({
  id:z.uuid(),
  listingId:z.string().min(1).max(160),
  propertyId:z.string().min(1).max(160).nullable(),
  state:z.enum(publicPulseState),
  category:z.enum(Object.keys(pulseCategories) as [PulseCategory]),
  detail:z.string().trim().min(1).max(140),
  caption:z.string().trim().min(1).max(500),
  tags:z.string().max(120),
  publishedAt:z.iso.datetime(),
  expiresAt:z.iso.datetime(),
  publisher:z.strictObject({
    id:z.string().min(1).max(160),
    label:z.string().min(1).max(160),
    role:z.enum(["landlord","agent"]),
    verification:z.enum(["verified","pending","unverified","revoked"]),
  }),
  media:z.array(pulseMedia).max(pulseLimits.items),
  synthetic:z.literal(true),
});
export type PublicPulseStatus = z.infer<typeof publicPulseStatus>;

export const propertyWatchCategory = ["price","availability","viewing","pulse","significant"] as const;
export type PropertyWatchCategory = typeof propertyWatchCategory[number];
export const propertyWatchPreferences = z.strictObject({
  categories:z.array(z.enum(propertyWatchCategory)).max(propertyWatchCategory.length),
  frequency:z.enum(["immediate","daily","weekly"]),
  muted:z.boolean(),
});
export type PropertyWatchPreferences = z.infer<typeof propertyWatchPreferences>;
export const propertyWatch = z.strictObject({
  propertyKey:z.string().min(1).max(160),
  propertyId:z.string().nullable(),
  listingId:z.string().min(1).max(160),
  preferences:propertyWatchPreferences,
  watchedAt:z.iso.datetime(),
});
export type PropertyWatch = z.infer<typeof propertyWatch>;
export interface PropertyWatchService {
  list():PropertyWatch[];
  get(propertyKey:string):PropertyWatch|null;
  watch(propertyKey:string,listingId:string,propertyId:string|null,preferences?:PropertyWatchPreferences):PropertyWatch[];
  update(propertyKey:string,preferences:PropertyWatchPreferences):PropertyWatch[];
  mute(propertyKey:string):PropertyWatch[];
  unwatch(propertyKey:string):PropertyWatch[];
}

export const pulseDiscoveryFilter = ["for-you","saved","price","availability","viewing"] as const;
export type PulseDiscoveryFilter = typeof pulseDiscoveryFilter[number];
export const pulseMatchingExplanation = z.strictObject({
  intentionId:z.string().nullable(),
  intentionName:z.string().nullable(),
  matched:z.array(z.string()).max(30),
  preferred:z.array(z.string()).max(30),
  unmatched:z.array(z.string()).max(30),
  unknown:z.array(z.string()).max(30),
  budget:z.enum(["suitable","unknown","over"]),
  location:z.enum(["suitable","unknown","unmatched"]),
  availability:z.enum(["suitable","unknown","unavailable"]),
  commute:z.enum(["available","unknown","unavailable"]),
});
export type PulseMatchingExplanation = z.infer<typeof pulseMatchingExplanation>;
export const pulsePropertyGroup = z.strictObject({
  propertyKey:z.string().min(1).max(160),
  propertyId:z.string().nullable(),
  listingId:z.string().min(1).max(160),
  statuses:z.array(publicPulseStatus).min(1).max(pulseLimits.items),
  explanation:pulseMatchingExplanation,
  unseen:z.number().int().min(0).max(pulseLimits.items),
  updatedAt:z.iso.datetime(),
});
export type PulsePropertyGroup = z.infer<typeof pulsePropertyGroup>;
export const pulseDiscoveryFeedback = z.enum([
  "too_expensive","wrong_location","insufficient_bedrooms","wrong_property_type",
  "unsuitable_availability","already_seen","not_interested_update","not_interested_property","misleading",
]);
export type PulseDiscoveryFeedback = z.infer<typeof pulseDiscoveryFeedback>;

export const pulseDiscoveryScenario = z.enum([
  "active","expired","withdrawn","restricted","revoked","property-unavailable","property-deleted",
]);
export type PulseDiscoveryScenario = z.infer<typeof pulseDiscoveryScenario>;

export const pulseDiscoveryCursor = z.strictObject({
  cursor:z.string().max(160).nullable(),
  limit:z.number().int().min(1).max(50),
});
export type PulseDiscoveryCursor = z.infer<typeof pulseDiscoveryCursor>;
export const pulseDiscoveryPage = z.strictObject({
  items:z.array(pulsePropertyGroup),
  nextCursor:z.string().max(160).nullable(),
  explanation:z.strictObject({version:z.string(),mode:z.literal("deterministic")}),
});
export type PulseDiscoveryPage = z.infer<typeof pulseDiscoveryPage>;

export const savedPropertyReference = z.strictObject({
  listingId:z.string().min(1).max(160),
  propertyId:z.string().nullable(),
  kind:z.enum(["demo","published"]),
});
export type SavedPropertyReference = z.infer<typeof savedPropertyReference>;

export const pulseViewedStatus = z.strictObject({
  statusId:z.string().min(1).max(160),
  propertyKey:z.string().min(1).max(160),
  viewedAt:z.iso.datetime(),
});
export type PulseViewedStatus = z.infer<typeof pulseViewedStatus>;
export interface PulseViewedStateService {
  seen(statusIds:string[]):boolean[];
  seenStatus(statusId:string):boolean;
  markSeen(propertyKey:string,statusId:string,viewedAt?:string):PulseViewedStatus[];
  list():PulseViewedStatus[];
}

export const pulseFeedPosition = z.strictObject({
  scroll:z.number().finite().min(0).max(1_000_000),
  propertyKey:z.string().min(1).max(160).nullable(),
  statusId:z.string().min(1).max(160).nullable(),
  filter:z.enum(pulseDiscoveryFilter),
  intentionId:z.string().max(160).nullable(),
  limit:z.number().int().min(6).max(100),
});
export type PulseFeedPosition = z.infer<typeof pulseFeedPosition>;
export interface PulsePositionService {
  readFeed():PulseFeedPosition|null;
  saveFeed(position:PulseFeedPosition):void;
  readProperty(propertyKey:string):string|null;
  saveProperty(propertyKey:string,statusId:string):void;
  clearProperty(propertyKey:string):void;
}
