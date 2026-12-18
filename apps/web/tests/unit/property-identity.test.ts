import { expect, test } from "vitest";
import {
  createIdentityResolver,
  normaliseAddress,
  type IdentityRecord,
  type Decision,
} from "@evolvaer/property-core";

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

test("KW-305 labelled retrieval and suggestion evaluation", () => {
  let positives = 0,
    retrieved = 0,
    tp = 0,
    fp = 0,
    unresolved = 0;
  const distractor = {
    ...home,
    id: id(3),
    address: { precision: "postcode" as const, postcode: "DISTRACTOR" },
  };
  for (const [label, same, a, b, expected] of pairs) {
    const result = createIdentityResolver([indexed(b), distractor], options)(a);
    expect(result.truncated).toBe(false);
    expect(result.candidates.some((c) => c.candidateId === distractor.id)).toBe(false);
    const decision = result.candidates.at(0)?.decision ?? "not_retrieved";
    expect(decision, label).toBe(expected);
    if (same) {
      positives++;
      if (decision !== "not_retrieved") retrieved++;
    }
    if (decision === "exact_match" || decision === "strong_candidate") same ? tp++ : fp++;
    if (decision === "possible_match" || decision === "not_retrieved") unresolved++;
  }
  console.log("KW-305 synthetic evaluation", {
    pairs: pairs.length,
    positives,
    retrieved,
    tp,
    fp,
    falseNegatives: positives - tp,
    precision: tp / (tp + fp),
    recall: tp / positives,
    unresolved,
  });
  expect(fp).toBe(0);
});

test("explanations separate missing, matching and conflicting signals without raw inputs", () => {
  const a = flat("1");
  const before = structuredClone(a);
  const result = createIdentityResolver([indexed(flat())])(a);
  expect(result.mode).toBe("suggestion_only");
  const [hit] = result.candidates;
  expect(hit).toMatchObject({
    algorithmVersion: "kw-305.1",
    candidateId: id(2),
    recommendedAction: "request_more_evidence",
  });
  expect(hit.matchingFeatures).toContain("buildingNumber");
  expect(hit.missingFeatures).toContain("unit");
  expect(hit.features.unit).toBeNull();
  expect(JSON.stringify(hit)).not.toContain("Willow");
  expect(a).toEqual(before);
  const conflict = createIdentityResolver([indexed(flat("2"))])(a).candidates[0];
  expect(conflict.contradictions).toContainEqual({ feature: "unit", blocking: true });
  expect(conflict.recommendedAction).toBe("block_match");
});

test("does not cross scopes, principals, levels or demo boundaries", () => {
  const owner = {
    ...home,
    origin: "user_private" as const,
    visibility: { scope: "private" as const, ownerId: id(10) },
  };
  const resolve = createIdentityResolver([indexed(owner)]);
  expect(resolve({ ...owner, visibility: { scope: "private", ownerId: id(11) } }).candidates).toEqual(
    [],
  );
  expect(resolve({ ...owner, scopeId: id(99) }).candidates).toEqual([]);
  expect(() => resolve({ ...owner, visibility: { scope: "public" } })).toThrow();
  expect(createIdentityResolver([indexed(flat("1"))])(home).candidates).toEqual([]);
  expect(
    createIdentityResolver([indexed(home)])({ ...home, origin: "published_listing" }).candidates,
  ).toEqual([]);
  expect(createIdentityResolver([home])(home).candidates).toEqual([]);
});

test("registry must be explicitly trusted and unit confirmation is independent of source reliability", () => {
  expect(createIdentityResolver([indexed(sparse)])(sparse).candidates[0].decision).toBe("no_match");
  expect(
    createIdentityResolver([indexed({ ...home, reliability: "low" })])(home).candidates[0].decision,
  ).toBe("possible_match");
  const tentative = { ...flat("1"), unitConfirmed: false };
  expect(
    createIdentityResolver([indexed(flat("2"))])(tentative).candidates[0].contradictions,
  ).toContainEqual({ feature: "unit", blocking: false });
  expect(normaliseAddress(flat("01-A").address).unit).toBe("01-a");
});

test("geographic candidate retrieval crosses grid and longitude boundaries", () => {
  const location = (longitude: number): IdentityRecord => ({
    ...home,
    address: { precision: "unknown", coordinates: { latitude: 0, longitude } },
  });
  const hit = createIdentityResolver([indexed(location(-179.99999))])(location(179.99999)).candidates[0];
  expect(hit.features.proximity).toBe(1);
  expect(hit.decision).toBe("no_match");
});

test("dense buckets are bounded, deterministic and preserve selective retrieval", () => {
  const rows = Array.from({ length: 150 }, (_, n) => ({ ...home, id: id(n + 2) }));
  const query = { ...home, identifiers: registry("one") };
  rows[149].identifiers = query.identifiers;
  const first = createIdentityResolver(rows, options)(query);
  expect(first.candidates).toHaveLength(100);
  expect(first.truncated).toBe(true);
  expect(first.candidates[0].candidateId).toBe(id(151));
  expect(createIdentityResolver([...rows].reverse(), options)(query)).toEqual(first);
});

test("structured building IDs and provider keys retrieve candidates without granting authority", () => {
  const building = { ...home, address: { precision: "building" as const, buildingIdentifier: "B-109" } };
  const provider = {
    ...home,
    address: undefined,
    identifiers: [{ kind: "provider" as const, namespace: "demo-registry", value: "109" }],
  };
  for (const item of [building, provider]) {
    const [hit] = createIdentityResolver([indexed(item)], options)(item).candidates;
    expect(hit.decision).toBe("no_match");
    expect(hit.features.registry).toBeNull();
  }
});

test("the same postcode cannot disguise distant coordinates or inconsistent specifications", () => {
  const first = { ...home, address: { ...address, coordinates: point } };
  const second = indexed({
    ...home,
    bedrooms: 4,
    bathrooms: 2,
    physicalType: "bungalow",
    address: { ...address, coordinates: { ...point, latitude: 52.51 } },
  });
  const [hit] = createIdentityResolver([second])(first).candidates;
  expect(hit.contradictions.map((issue) => issue.feature)).toEqual(
    expect.arrayContaining(["bedrooms", "bathrooms", "physicalType", "proximity"]),
  );
  expect(hit.recommendedAction).not.toBe("review_identity");
});

test("unknown geography, floor, counts and address are not treated as shared evidence", () => {
  const first = {
    ...sparse,
    bedrooms: undefined,
    bathrooms: undefined,
    physicalType: "unknown" as const,
  };
  const [hit] = createIdentityResolver([indexed(first)], options)(first).candidates;
  expect(hit.missingFeatures).toEqual(
    expect.arrayContaining([
      "bedrooms",
      "bathrooms",
      "physicalType",
      "floor",
      "postcode",
      "street",
      "proximity",
    ]),
  );
  expect(hit.features.registry).toBe(1);
  expect(hit.reason).toContain("registry");
  expect(() => createIdentityResolver([first, first])).toThrow("Duplicate");
});
