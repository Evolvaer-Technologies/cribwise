import { describe, expect, test } from "vitest";
import {
  containsTarget,
  offerFromPublicOption,
  PropertyAddressSchema,
  PropertyAttributeSchema,
  PropertyEvidenceSchema,
  PropertyIdentifierSchema,
  PropertyInsightSchema,
  PropertyMatchCandidateSchema,
  PropertyObservationSchema,
  PropertySchema,
  PropertyUnitSchema,
  RentalOfferSchema,
  type Property,
  type PublicComparison,
  type RentalOffer,
} from "@evolvaer/contracts";
import { sampleComparisons } from "@/lib/demo-comparison";

const id = (n: number) => `aa000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const room = { level: "room", id: id(3), physicalType: "room", occupancy: "unknown" } as const;
const dwelling = {
  level: "dwelling",
  id: id(2),
  physicalType: "flat",
  occupancy: "shared_flat",
} as const;
const property: Property = {
  id: id(1),
  level: "building",
  origin: "demo",
  physicalType: "terraced_house",
  occupancy: "shared_house",
  hmo: { status: "known", value: true },
  units: [{ ...dwelling, rooms: [room] }],
};
const target = { level: "room", id: room.id } as const;
const context = { id: id(4), origin: "demo", target } as const;
const at = "2026-12-18T12:00:00Z";
const unknown = { status: "unknown" } as const;

describe("physical form and hierarchy", () => {
  test.each([
    "detached_house",
    "semi_detached_house",
    "terraced_house",
    "flat",
    "apartment",
    "studio",
    "bungalow",
    "apartment_building",
    "purpose_built_student_accommodation",
    "other",
    "unknown",
  ])("accepts %s independently of occupancy", (physicalType) => {
    expect(PropertySchema.parse({ ...property, physicalType, units: [] }).physicalType).toBe(
      physicalType,
    );
  });

  test.each(["hmo", "shared_house", "private_room", "castle", "", null])(
    "rejects physical type %s",
    (physicalType) => {
      expect(PropertySchema.safeParse({ ...property, physicalType }).success).toBe(false);
    },
  );

  test("preserves nested units and resolves only the correct entity level", () => {
    expect(PropertySchema.parse(property)).toEqual(property);
    expect(containsTarget(property, property)).toBe(true);
    expect(containsTarget(property, dwelling)).toBe(true);
    expect(containsTarget(property, target)).toBe(true);
    expect(containsTarget(property, { ...target, level: "dwelling" })).toBe(false);
    expect(containsTarget(property, { ...target, id: id(77) })).toBe(false);
    expect(PropertySchema.parse({ ...property, units: [room] }).units).toEqual([room]);
  });

  test("rejects duplicate IDs, non-UUIDs, room children and rooms presented as flats", () => {
    expect(PropertySchema.safeParse({ ...property, units: [...property.units!, room] }).success).toBe(
      false,
    );
    expect(PropertySchema.safeParse({ ...property, id: "side-A" }).success).toBe(false);
    expect(PropertyUnitSchema.safeParse({ ...room, rooms: [room] }).success).toBe(false);
    expect(PropertyUnitSchema.safeParse({ ...room, physicalType: "flat" }).success).toBe(false);
    expect(PropertyUnitSchema.safeParse({ ...dwelling, rooms: [room, room] }).success).toBe(false);
  });
});

test("addresses can be omitted, withheld, approximate or structured without UK assumptions", () => {
  expect(PropertySchema.parse(property).address).toBeUndefined();
  for (const address of [
    { precision: "unknown", original: "  Location withheld  " },
    { precision: "locality", locality: "Lagos" },
    { precision: "postcode", postcode: "00100", country: "Finland" },
    {
      precision: "unit",
      buildingIdentifier: "B",
      unitIdentifier: "001",
      coordinates: { latitude: 0, longitude: 0, accuracyMetres: 50 },
    },
  ])
    expect(PropertyAddressSchema.parse(address)).toEqual(address);
  const identifier = { namespace: "example", kind: "registry", value: "00017" };
  expect(PropertyIdentifierSchema.parse(identifier)).toEqual(identifier);
});

test.each([
  { precision: "unit" },
  { precision: "postcode", postcode: " " },
  { precision: "unknown", coordinates: { longitude: 15 } },
  { precision: "unknown", coordinates: { latitude: 91, longitude: 0 } },
  { precision: "unknown", coordinates: { latitude: 0, longitude: -181 } },
])("rejects malformed address %j", (address) => {
  expect(PropertyAddressSchema.safeParse(address).success).toBe(false);
});

test.each(["unknown", "unavailable", "not_applicable"])(
  "preserves %s without a fabricated value",
  (status) => {
    const field = { key: "floor_area", value: { status, original: " N/A " } };
    expect(PropertyAttributeSchema.parse(field)).toEqual(field);
    expect(
      PropertyAttributeSchema.safeParse({ ...field, value: { status, value: false } }).success,
    ).toBe(false);
  },
);

test("measurements require explicit units and preserve zero and false", () => {
  const parse = (value: unknown) =>
    PropertyAttributeSchema.safeParse({ key: "example", value: { status: "known", value } });
  for (const value of [false, { amount: 0, unit: "count" }, { amount: 32.5, unit: "m2" }])
    expect(parse(value).success).toBe(true);
  for (const value of [
    null,
    10,
    { amount: 3 },
    { amount: -3, unit: "m" },
    { amount: 1.5, unit: "count" },
    { amount: Infinity, unit: "ft" },
    { amount: 1, unit: "mystery" },
  ])
    expect(parse(value).success).toBe(false);
});

test("evidence, observations and insights retain provenance independently of confidence", () => {
  const evidence = PropertyEvidenceSchema.parse({
    ...context,
    sourceType: "listing",
    sourceReference: "fixture-1",
    capturedAt: at,
    verification: "unverified",
    confidence: { status: "known", value: 0.95 },
    original: { room: "01" },
  });
  expect(evidence.verification).toBe("unverified");
  expect(
    PropertyEvidenceSchema.safeParse({ ...evidence, confidence: { status: "known", value: 1.1 } })
      .success,
  ).toBe(false);
  const observation = PropertyObservationSchema.parse({
    ...context,
    id: id(5),
    observedAt: unknown,
    evidenceIds: [evidence.id],
    attribute: { key: "noise", value: { status: "known", value: "quiet" } },
  });
  expect(observation.target).toEqual(target);
  expect(
    PropertyObservationSchema.safeParse({ ...observation, target: { level: "floor", id: room.id } })
      .success,
  ).toBe(false);
  const insight = {
    ...context,
    id: id(6),
    generatedAt: at,
    summary: "One demo report",
    confidence: unknown,
    evidenceIds: [evidence.id],
    observationIds: [observation.id],
  };
  expect(PropertyInsightSchema.parse(insight)).toEqual(insight);
  expect(PropertyInsightSchema.safeParse({ ...insight, evidenceIds: [] }).success).toBe(false);
});

test("matches compare distinct entities at the same level", () => {
  const match = {
    id: id(7),
    origin: "demo",
    subject: target,
    candidate: { ...target, id: id(8) },
    confidence: unknown,
    reasons: ["Same unit label"],
    evidenceIds: [id(4)],
  };
  expect(PropertyMatchCandidateSchema.parse(match)).toEqual(match);
  for (const candidate of [target, { level: "building", id: property.id }])
    expect(PropertyMatchCandidateSchema.safeParse({ ...match, candidate }).success).toBe(false);
});

test("legacy A/B comparison adapts without altering periods, inferring occupancy or mutating data", () => {
  const old: PublicComparison = {
    publicId: "fixture",
    title: "Demo",
    options: [
      {
        side: "A",
        displayName: "One",
        rent: { amount: 840, currency: "GBP", period: "month" },
        contractWeeks: 44,
      },
      { side: "B", displayName: "Two" },
    ],
  };
  const before = structuredClone(old);
  const adapted: RentalOffer = offerFromPublicOption(old.options[0], context);
  expect(adapted.rent).toEqual({
    status: "known",
    value: { ...old.options[0].rent, basis: "unknown" },
    original: old.options[0].rent,
  });
  expect(adapted.offerType).toBe("unknown");
  expect(adapted.contract).toMatchObject({ value: { amount: 44, unit: "week" } });
  expect(offerFromPublicOption(old.options[1], context).rent).toEqual(unknown);
  expect(old).toEqual(before);
  for (const example of sampleComparisons) {
    for (const option of example.options) {
      const { rent } = offerFromPublicOption(option, context);
      expect(rent.original).toEqual(option.rent);
    }
  }
});

test("offer type, billing basis and period are independent", () => {
  const value = { amount: 100, currency: "GBP", period: "week", basis: "person" };
  const offer = {
    ...context,
    offerType: "private_room",
    rent: { status: "known", value },
    bills: unknown,
    contract: unknown,
  };
  expect(RentalOfferSchema.parse(offer)).toEqual(offer);
  for (const change of [{ amount: -1 }, { period: "sometimes" }, { basis: "studio" }, { currency: "" }])
    expect(
      RentalOfferSchema.safeParse({ ...offer, rent: { ...offer.rent, value: { ...value, ...change } } })
        .success,
    ).toBe(false);
});
