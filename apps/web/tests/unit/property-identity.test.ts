import { expect, test } from "vitest";
import { createIdentityResolver, normaliseAddress, type IdentityRecord } from "@evolvaer/property-core";

import {
  id,
  options,
  registry,
  address,
  home,
  flat,
  point,
  sparse,
  indexed,
  pairs,
} from "../../../../evaluation/synthetic/v1/identity";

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
