import type { IdentityRecord, Decision } from "@evolvaer/property-core";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const options = { trustedRegistryNamespaces: ["demo-registry"] };
const registry = (value: string) => [{ kind: "registry" as const, namespace: "demo-registry", value }];
const address = {
  buildingNumber: "17",
  street: "Willow Road",
  postcode: "XX1 2YZ",
  locality: "Exampleton",
  precision: "building" as const,
};
const home: IdentityRecord = {
  id: id(1),
  level: "building",
  scopeId: id(90),
  visibility: { scope: "public" },
  origin: "demo",
  address,
  physicalType: "terraced_house",
  bedrooms: 3,
  bathrooms: 1,
  reliability: "high",
};
function flat(unit?: string): IdentityRecord {
  return {
    ...home,
    level: "dwelling",
    physicalType: "flat",
    unitConfirmed: !!unit,
    address: { ...address, precision: unit ? "unit" : "building", unitIdentifier: unit },
  };
}
function room(unit: string, parentUnit?: string): IdentityRecord {
  return { ...flat(unit), level: "room", physicalType: "room", parentUnit };
}
const point = { latitude: 51.51, longitude: -0.12 };
const geo: IdentityRecord = { ...home, address: { precision: "unknown", coordinates: point } };
const partial: IdentityRecord = {
  ...home,
  address: { precision: "postcode", postcode: address.postcode },
};
const sparse: IdentityRecord = { ...home, address: undefined, identifiers: registry("0001") };
const named: IdentityRecord = {
  ...home,
  address: { ...address, buildingNumber: undefined, buildingName: "Demo House" },
};
const indexed = (row: IdentityRecord) => ({ ...row, id: id(2) });

// Synthetic ground truth is independent of the recommended action.
// Each pair is a separate retrieval experiment with a non-matching distractor.
type Pair = [string, boolean, IdentityRecord, IdentityRecord, Decision | "not_retrieved"];
const pairs: Pair[] = [
  ["trusted registry only", true, sparse, sparse, "exact_match"],
  [
    "formatted address",
    true,
    home,
    { ...home, address: { ...address, street: "  WILLOW  Rd.", postcode: "xx12yz" } },
    "strong_candidate",
  ],
  [
    "street spelling",
    true,
    home,
    { ...home, address: { ...address, street: "Wilow Road" } },
    "strong_candidate",
  ],
  ["same named building", true, named, named, "strong_candidate"],
  ["same flat", true, flat("Flat 4B"), flat("4b"), "strong_candidate"],
  [
    "shared house, same confirmed room",
    true,
    room("A", "house-17"),
    room("A", "house-17"),
    "strong_candidate",
  ],
  ["postcode only", true, partial, partial, "no_match"],
  ["one missing flat label", true, flat(), flat("4B"), "possible_match"],
  ["room parent missing", true, room("1"), room("1"), "possible_match"],
  [
    "street but no locality",
    true,
    home,
    { ...home, address: { precision: "building", street: address.street, buildingNumber: "17" } },
    "possible_match",
  ],
  ["incomplete identity", true, home, { ...home, address: undefined }, "not_retrieved"],
  ["different flats", false, flat("1"), flat("2"), "contradictory_identity"],
  [
    "registry collision with different flats",
    false,
    { ...flat("1"), identifiers: registry("a") },
    { ...flat("2"), identifiers: registry("a") },
    "contradictory_identity",
  ],
  ["shared house, different rooms", false, room("A"), room("B"), "contradictory_identity"],
  [
    "room label reused in different flats",
    false,
    room("1", "A"),
    room("1", "B"),
    "contradictory_identity",
  ],
  [
    "different registry IDs",
    false,
    { ...home, identifiers: registry("01") },
    { ...home, identifiers: registry("1") },
    "contradictory_identity",
  ],
  ["same map pin", false, geo, geo, "no_match"],
  [
    "postcode and map pin",
    false,
    { ...geo, address: { ...partial.address!, coordinates: point } },
    { ...geo, address: { ...partial.address!, coordinates: point } },
    "no_match",
  ],
  [
    "next door",
    false,
    home,
    { ...home, address: { ...address, buildingNumber: "17A" } },
    "contradictory_identity",
  ],
  ["different units with missing labels", false, flat(), flat(), "possible_match"],
  [
    "different floors",
    false,
    { ...flat("A"), floor: "2" },
    { ...flat("A"), floor: "3" },
    "possible_match",
  ],
  [
    "different cities",
    false,
    home,
    { ...home, address: { ...address, locality: "Elsewhere", postcode: "ZZ1" } },
    "no_match",
  ],
];

export { id, options, registry, address, home, flat, point, sparse, indexed, pairs };
