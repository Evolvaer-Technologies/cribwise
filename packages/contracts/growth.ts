import { z } from "zod";

export const growthActivity = z.enum(["view","save","compare","shortlisted","chosen","undecided","tool_opened"]);
export type GrowthActivity = z.infer<typeof growthActivity>;
export const growthEventV1 = z.strictObject({
  version:z.literal(1),origin:z.literal("published_listing"),id:z.uuidv4(),name:growthActivity,
  listingIds:z.array(z.uuid()).min(1).max(6),
}).refine(({name,listingIds})=>new Set(listingIds).size===listingIds.length &&
  (["view","save"].includes(name)?listingIds.length===1:listingIds.length>=2));
export const growthStatus = z.strictObject({
  enabled:z.boolean(),analytics:z.boolean(),experiments:z.boolean(),
  channel:z.enum(["direct","search","community","referral","other"]).nullable(),invite:z.uuid().nullable(),
});
export type GrowthStatus=z.infer<typeof growthStatus>;

