import { EntityIdSchema } from "@evolvaer/contracts";
import { z } from "zod";

const amount = z.number().nonnegative().max(1_000_000);
export const home = z.object({
  id: EntityIdSchema,
  name: z.string().trim().min(1).max(200),
  area: z.string().trim().min(1).max(200),
  rent: amount.positive(),
  bills: amount,
  deposit: amount.nullable(),
  weeks: z.int().positive().max(520),
  beds: z.int().nonnegative(),
  garden: z.boolean(),
  move: z.string().max(120),
  source: z.string().max(100),
  propertyId: EntityIdSchema.nullable(),
});
export const catalogue = z.object({
  available: z.boolean(),
  listings: z.array(home).max(1000),
  records: z.array(z.object({ propertyId: EntityIdSchema, label: z.string().max(120) })).max(500),
});
export type Home = z.infer<typeof home>;
export type Catalogue = z.infer<typeof catalogue>;
