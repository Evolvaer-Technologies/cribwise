import { z } from "zod";
import {
  DataOriginSchema,
  EntityIdSchema,
  EvidenceVisibilitySchema,
  NonBlankTextSchema,
  PropertyAddressSchema,
  PropertyIdentifierSchema,
  PropertyTargetSchema,
  PropertyTypeSchema,
} from "@evolvaer/contracts";

// Project only identity fields from one KW-304 row and its authorised evidence.
export const IdentityRecordSchema = PropertyTargetSchema.extend({
  scopeId: EntityIdSchema,
  visibility: EvidenceVisibilitySchema,
  origin: DataOriginSchema,
  address: PropertyAddressSchema.optional(),
  identifiers: z.array(PropertyIdentifierSchema).max(64).optional(),
  physicalType: PropertyTypeSchema.or(z.literal("room")).optional(),
  floor: NonBlankTextSchema.optional(),
  unitConfirmed: z.boolean().optional(),
  parentUnit: NonBlankTextSchema.optional(),
  bedrooms: z.int().nonnegative().optional(),
  bathrooms: z.int().nonnegative().optional(),
  reliability: z.enum(["high", "medium", "low", "unknown"]).optional(),
}).refine(
  (r) =>
    (r.origin !== "user_private" || r.visibility.scope === "private") &&
    (r.origin !== "user_shared" || r.visibility.scope === "group_shared") &&
    (!r.unitConfirmed || !!r.address?.unitIdentifier) &&
    (r.physicalType === undefined || (r.level === "room") === (r.physicalType === "room")),
  "Invalid identity scope, physical type or unit confirmation",
);
export type IdentityRecord = z.infer<typeof IdentityRecordSchema>;

function token(value?: string) {
  return value?.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ") || undefined;
}

const suffixes = new Map([
  ["rd", "road"],
  ["st", "street"],
  ["ave", "avenue"],
  ["ln", "lane"],
  ["cl", "close"],
]);

export function normaliseAddress(address?: IdentityRecord["address"]) {
  const words = token(address?.street)?.replace(/[.,]/gu, "").split(" ");
  if (words) {
    const last = words.length - 1;
    words[last] = suffixes.get(words[last]) ?? words[last];
  }
  return {
    street: words?.join(" ") || undefined,
    postcode: token(address?.postcode)?.replace(/\s/g, ""),
    buildingIdentifier: token(address?.buildingIdentifier),
    buildingNumber: token(address?.buildingNumber),
    buildingName: token(address?.buildingName),
    unit: token(address?.unitIdentifier)?.replace(/^(flat|apartment|apt|unit|room)\s+/u, ""),
    locality: token(address?.locality),
    country: token(address?.country),
    precision: address?.precision,
    coordinates: address?.coordinates,
  };
}

export function prepare(input: IdentityRecord) {
  const r = IdentityRecordSchema.parse(input);
  const { address, identifiers, visibility, scopeId, level, origin, ...fields } = r;
  return {
    ...fields,
    level,
    ...normaliseAddress(address),
    floor: token(r.floor),
    parentUnit: token(r.parentUnit),
    partition: JSON.stringify([scopeId, visibility, level, origin === "demo"]),
    identifiers: identifiers ?? [],
  };
}
export type Prepared = ReturnType<typeof prepare>;
