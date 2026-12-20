import { z } from "zod";
import { serviceContext, utilityLabel, readService } from "./utilities";
import type { PassportFact } from "./property-passport";

const network = z.strictObject({
  operator: utilityLabel,
  generation: z.enum(["2G", "3G", "4G", "5G", "unknown"]),
  indoor: z.enum(["good", "variable", "poor", "none"]).nullable(),
  outdoor: z.enum(["good", "variable", "poor", "none"]).nullable(),
});
const measurement = z
  .strictObject({
    location: z.enum(["indoor", "outdoor"]),
    downloadMbps: z.number().nonnegative().nullable(),
    uploadMbps: z.number().nonnegative().nullable(),
  })
  .refine((m) => m.downloadMbps !== null || m.uploadMbps !== null);
export const mobileSchema = serviceContext.safeExtend({
  observations: z
    .array(
      z.discriminatedUnion("kind", [
        network.extend({ kind: z.literal("modelled") }),
        network.extend({ kind: z.literal("resident_reported") }),
        network.extend({ kind: z.literal("resident_measured"), measurement }),
      ]),
    )
    .min(1)
    .max(8),
});
export type MobileData = z.infer<typeof mobileSchema>;
export const mobileFact = (fact: PassportFact) => readService(fact, "mobile", mobileSchema);
