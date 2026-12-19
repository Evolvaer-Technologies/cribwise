import "server-only";
import { z } from "zod";
import { EntityIdSchema, PropertyTargetSchema } from "@evolvaer/contracts";
import { publishedId } from "../data-origin";

export function homesEnabled() {
  return process.env.KRIBWISE_HOMES_PASSPORT === "1";
}

// Only explicitly reviewed public display data. Never derive an address from private evidence.
const entry = z
  .strictObject({
    characteristics: z
      .strictObject({
        target: PropertyTargetSchema,
        furnishing: z.string().trim().min(1).max(150).optional(),
        parking: z.string().trim().min(1).max(150).optional(),
        accessibility: z.string().trim().min(1).max(300).optional(),
        outdoorSpace: z.string().trim().min(1).max(150).optional(),
      })
      .optional(),
    photos: z
      .array(
        z.strictObject({
          permission: z.literal("approved"),
          src: z.string().regex(/^\/homes-media\/[a-zA-Z0-9_-]+\.(?:avif|webp|png|jpe?g)$/),
          alt: z.string().trim().min(1).max(200),
          credit: z.string().trim().min(1).max(160),
        }),
      )
      .max(12)
      .optional(),
    listingId: EntityIdSchema.refine(publishedId).optional(),
    propertyId: EntityIdSchema.optional(),
    label: z.string().trim().min(1).max(120).optional(),
    address: z.string().trim().min(1).max(160).optional(),
    postcode: z.string().trim().min(1).max(12).optional(),
  })
  .refine((row) => !row.characteristics || row.characteristics.target.id === row.propertyId)
  .refine((row) => row.listingId || (row.propertyId && row.label));
export type DirectoryEntry = z.infer<typeof entry>;
export function homesDirectory(): DirectoryEntry[] {
  if (!homesEnabled()) return [];
  try {
    const rows = z
      .array(entry)
      .max(500)
      .parse(JSON.parse(process.env.KRIBWISE_HOMES_DIRECTORY ?? "[]"));
    const keys = rows.map((row) => row.listingId ?? "property-" + row.propertyId);
    return new Set(keys).size === rows.length ? rows : [];
  } catch {
    return [];
  }
}
