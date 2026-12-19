import { z } from "zod";
import { serviceContext, utilityLabel, readService } from "./utilities";
import type { PassportFact } from "./property-passport";

export const speedMbps = z.number().nonnegative().nullable();
export const broadbandSchema = serviceContext
  .safeExtend({
    kind: z.enum(["infrastructure", "advertised", "resident_measured"]),
    technology: utilityLabel.nullable(),
    downloadMbps: speedMbps,
    uploadMbps: speedMbps,
    fullFibre: z.boolean().nullable(),
    gigabit: z.boolean().nullable(),
    providers: z.array(utilityLabel).max(12).nullable(),
  })
  .refine(
    (x) =>
      x.kind === "infrastructure" ||
      (x.fullFibre === null && x.gigabit === null && x.providers === null),
    "Only infrastructure records can describe availability",
  );
export type BroadbandData = z.infer<typeof broadbandSchema>;
export const broadbandFact = (fact: PassportFact) => readService(fact, "broadband", broadbandSchema);
