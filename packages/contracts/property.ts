import { z } from "zod";

export const EntityIdSchema = z.uuid().lowercase();
export const DataOriginSchema = z.enum([
  "demo",
  "user_private",
  "user_shared",
  "community_public",
  "published_listing",
  "official_source",
  "derived_intelligence",
]);
export type DataOrigin = z.infer<typeof DataOriginSchema>;

export const NonBlankTextSchema = z
  .string()
  .refine((value) => value.trim().length > 0, "Expected non-blank text");

// Missing values never carry a normalized value. Keep raw source data separate.
export function fieldSchema<T extends z.ZodType>(value: T) {
  const original = z.json().optional();
  return z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("known"), value, original }),
    z.strictObject({ status: z.enum(["unknown", "unavailable", "not_applicable"]), original }),
  ]);
}

export const PropertyIdentifierSchema = z.strictObject({
  namespace: NonBlankTextSchema,
  value: NonBlankTextSchema,
  kind: z.enum(["building", "unit", "registry", "provider", "other"]),
});
export type PropertyIdentifier = z.infer<typeof PropertyIdentifierSchema>;

export const PropertyAddressSchema = z
  .strictObject({
    precision: z.enum([
      "unknown",
      "country",
      "region",
      "locality",
      "postcode",
      "street",
      "building",
      "unit",
    ]),
    buildingName: NonBlankTextSchema.optional(),
    buildingNumber: NonBlankTextSchema.optional(),
    buildingIdentifier: NonBlankTextSchema.optional(),
    unitIdentifier: NonBlankTextSchema.optional(),
    street: NonBlankTextSchema.optional(),
    locality: NonBlankTextSchema.optional(),
    region: NonBlankTextSchema.optional(),
    postcode: NonBlankTextSchema.optional(),
    country: NonBlankTextSchema.optional(),
    coordinates: z
      .strictObject({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracyMetres: z.number().nonnegative().optional(),
      })
      .optional(),
    original: z.json().optional(),
  })
  .refine((address) => {
    switch (address.precision) {
      case "unknown":
        return true;
      case "building":
        return !!(address.buildingIdentifier || address.buildingName || address.buildingNumber);
      case "unit":
        return !!address.unitIdentifier;
      default:
        return !!address[address.precision];
    }
  }, "Declared precision requires the corresponding address field");
export type PropertyAddress = z.infer<typeof PropertyAddressSchema>;

const dwellingTypes = [
  "detached_house",
  "semi_detached_house",
  "terraced_house",
  "flat",
  "apartment",
  "studio",
  "bungalow",
  "other",
  "unknown",
] as const;
export const PropertyTypeSchema = z.enum([
  ...dwellingTypes,
  "apartment_building",
  "purpose_built_student_accommodation",
]);
export type PropertyType = z.infer<typeof PropertyTypeSchema>;
export const OccupancyArrangementSchema = z.enum([
  "single_household",
  "shared_house",
  "shared_flat",
  "shared_room",
  "communal",
  "other",
  "unknown",
]);
export type OccupancyArrangement = z.infer<typeof OccupancyArrangementSchema>;

const entity = {
  id: EntityIdSchema,
  identifiers: z.array(PropertyIdentifierSchema).optional(),
  address: PropertyAddressSchema.optional(),
  occupancy: OccupancyArrangementSchema,
  hmo: fieldSchema(z.boolean()).optional(),
  original: z.json().optional(),
};
const room = z.strictObject({ ...entity, level: z.literal("room"), physicalType: z.literal("room") });
const dwelling = z.strictObject({
  ...entity,
  level: z.literal("dwelling"),
  physicalType: z.enum(dwellingTypes),
  rooms: z.array(room).optional(),
});

function uniqueIds(ids: string[]) {
  return ids.length === new Set(ids).size;
}

export const PropertyUnitSchema = z
  .discriminatedUnion("level", [dwelling, room])
  .refine(
    (unit) => unit.level === "room" || uniqueIds([unit.id, ...(unit.rooms ?? []).map((r) => r.id)]),
    "Duplicate unit ID",
  );
export type PropertyUnit = z.infer<typeof PropertyUnitSchema>;

export const PropertySchema = z
  .strictObject({
    ...entity,
    level: z.literal("building"),
    physicalType: PropertyTypeSchema,
    origin: DataOriginSchema,
    units: z.array(PropertyUnitSchema).optional(),
  })
  .refine(
    (property) => uniqueIds(entities(property).map((item) => item.id)),
    "Duplicate property or unit ID",
  );
export type Property = z.infer<typeof PropertySchema>;

function entities(property: { id: string; level: "building"; units?: PropertyUnit[] }) {
  return [
    property,
    ...(property.units ?? []).flatMap((unit) =>
      unit.level === "dwelling" ? [unit, ...(unit.rooms ?? [])] : [unit],
    ),
  ];
}

export const PropertyTargetSchema = z.strictObject({
  level: z.enum(["building", "dwelling", "room"]),
  id: EntityIdSchema,
});
export type PropertyTarget = z.infer<typeof PropertyTargetSchema>;

// Standalone schemas cannot verify membership in a separately supplied property.
export function containsTarget(property: Property, target: PropertyTarget): boolean {
  return entities(property).some((item) => item.level === target.level && item.id === target.id);
}
