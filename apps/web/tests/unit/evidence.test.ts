import { expect, test } from "vitest";
import {
  appendEvidence,
  assessInsight,
  canFlowTo,
  DerivedInsightSchema,
  EvidenceConflictSchema,
  EvidenceHistorySchema,
  EvidenceRecordSchema,
  EvidenceVisibilitySchema,
  type DerivedInsight,
  type EvidenceRecord,
  type EvidenceConflict,
} from "@evolvaer/contracts";

const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ref = (n: number, revision = 1) => ({ recordId: id(n), revision });
const at = (day: number) => `2026-01-${String(day).padStart(2, "0")}T00:00:00Z`;
const target = { level: "dwelling", id: id(9) } as const;
const visibility = { scope: "public" } as const;
const owner = { scope: "private", ownerId: id(21) } as const;
const group = { scope: "group_shared", groupId: id(22) } as const;
const restricted = { scope: "restricted", policyId: id(23) } as const;
const record: EvidenceRecord = {
  id: id(1),
  revision: 1,
  origin: "official_source",
  source: { type: "official", reference: "fixture-1" },
  target,
  targetMatch: "confirmed",
  claim: {
    key: "floor_area",
    original: " 72 sqm ",
    normalised: { status: "known", value: { amount: 72, unit: "m2" } },
  },
  observedAt: { status: "known", value: at(1) },
  retrievedAt: at(2),
  validity: { status: "known", value: { from: at(1), until: at(12) } },
  verification: "unverified",
  confidence: { dimension: "extraction", score: { status: "known", value: 1 }, method: "fixture" },
  visibility,
  supporting: [],
  processingVersion: "test-1",
};
const second: EvidenceRecord = {
  ...record,
  id: id(2),
  origin: "published_listing",
  source: { type: "listing", reference: "fixture-2" },
  claim: {
    key: "floor_area",
    original: "82 sqm",
    normalised: { status: "known", value: { amount: 82, unit: "m2" } },
  },
};
const insight: DerivedInsight = {
  id: id(3),
  target,
  summary: "Synthetic floor area estimate",
  generatedAt: at(5),
  derivation: { kind: "calculation", calculationVersion: "area-1" },
  supporting: [ref(1)],
  visibility,
  confidence: record.confidence,
};
const conflict: EvidenceConflict = {
  id: id(4),
  claims: [ref(1), ref(2)],
  identifiedAt: at(3),
  reason: "Area mismatch",
  visibility,
};
const resolution = {
  id: id(5),
  resolvedAt: at(4),
  resolvedBy: id(6),
  rationale: "Reviewed original measurements",
  outcome: { kind: "selected", selected: ref(1) },
} as const;
const evaluate = (records: EvidenceRecord[], conflicts: EvidenceConflict[] = [], result = insight) =>
  assessInsight(result, { records, conflicts }, at(6));

test("conflicting values survive selection without overwriting either source", () => {
  const records = [record, second];
  const original = structuredClone(records);
  expect(evaluate(records, [conflict])).toEqual({ valid: false, reason: "conflict" });
  const resolved = { ...conflict, resolution };
  expect(evaluate(records, [resolved])).toEqual({ valid: true });
  expect(evaluate(records, [resolved], { ...insight, supporting: [ref(2)] }).valid).toBe(false);
  expect(
    evaluate(records, [{ ...resolved, resolution: { ...resolution, resolvedAt: at(6) } }]).valid,
  ).toBe(false);
  expect(
    evaluate(records, [
      { ...resolved, resolution: { ...resolution, outcome: { kind: "inconclusive" } } },
    ]).valid,
  ).toBe(false);
  expect(records).toEqual(original);
  expect(records[0].claim.original).toBe(" 72 sqm ");
});

test("rejects self-conflicts, unrelated selections, mismatched keys and missing records", () => {
  expect(EvidenceConflictSchema.safeParse({ ...conflict, claims: [ref(1), ref(1)] }).success).toBe(
    false,
  );
  expect(
    EvidenceConflictSchema.safeParse({
      ...conflict,
      resolution: { ...resolution, outcome: { kind: "selected", selected: ref(1, 2) } },
    }).success,
  ).toBe(false);
  expect(evaluate([record], [conflict]).valid).toBe(false);
  expect(
    evaluate([record, { ...second, claim: { ...second.claim, key: "garden" } }], [conflict]).valid,
  ).toBe(false);
  expect(evaluate([record, { ...second, target: { level: "room", id: id(7) } }], [conflict]).valid).toBe(
    false,
  );
});

test("explicit missing observation time is retained and cannot imply freshness", () => {
  const undated = { ...record, observedAt: { status: "unknown" } } as const;
  expect(EvidenceRecordSchema.parse(undated).observedAt).toEqual({ status: "unknown" });
  expect(evaluate([undated])).toEqual({ valid: false, reason: "unknown_time" });
  expect(evaluate([{ ...record, validity: { status: "unavailable" } }]).valid).toBe(false);
  for (const patch of [
    { observedAt: undefined },
    { retrievedAt: undefined },
    { retrievedAt: at(1).slice(0, 10) },
    { observedAt: { status: "known", value: at(3) } },
    { validity: { status: "known", value: { from: at(5), until: at(4) } } },
  ])
    expect(EvidenceRecordSchema.safeParse({ ...record, ...patch }).success).toBe(false);
});

test("official status and perfect extraction do not establish matching, verification or currency", () => {
  expect(EvidenceRecordSchema.parse(record).verification).toBe("unverified");
  expect(evaluate([{ ...record, targetMatch: "unconfirmed" }])).toEqual({
    valid: false,
    reason: "unconfirmed_target",
  });
  expect(assessInsight(insight, { records: [record], conflicts: [] }, at(12))).toEqual({
    valid: false,
    reason: "expired",
  });
  expect(
    assessInsight(insight, { records: [record], conflicts: [] }, "2026-01-12T00:30:00+01:00").valid,
  ).toBe(true);
  expect(
    EvidenceRecordSchema.safeParse({
      ...record,
      confidence: { ...record.confidence, score: { status: "known", value: 1.1 } },
    }).success,
  ).toBe(false);
});

test.each(["withdrawn", "superseded", "disputed"] as const)("blocks %s evidence", (verification) => {
  expect(evaluate([{ ...record, verification }]).valid).toBe(false);
});

test("append-only revision pins invalidate old insights and reject duplicate updates", () => {
  const initial = { records: [record], conflicts: [] };
  const revision: EvidenceRecord = {
    ...record,
    revision: 2,
    verification: "corroborated",
    processingVersion: "test-2",
    corrects: ref(1),
  };
  const updated = appendEvidence(initial, revision);
  expect(initial.records).toHaveLength(1);
  expect(updated.records).toHaveLength(2);
  expect(() => appendEvidence(updated, revision)).toThrow();
  expect(EvidenceHistorySchema.safeParse({ ...initial, records: [record, record] }).success).toBe(false);
  expect(evaluate(updated.records)).toEqual({ valid: false, reason: "changed" });
  expect(evaluate(updated.records, [], { ...insight, supporting: [ref(1, 2)] }).valid).toBe(true);
  expect(evaluate([record, { ...second, supersedes: ref(1) }]).valid).toBe(false);
  expect(evaluate([])).toEqual({ valid: false, reason: "missing" });
});

test("private and processing scopes cannot expand or cross principals", () => {
  for (const scope of [owner, group, restricted]) {
    expect(canFlowTo(scope, scope)).toBe(true);
    expect(canFlowTo(visibility, scope)).toBe(true);
    expect(canFlowTo(scope, visibility)).toBe(false);
    expect(evaluate([{ ...record, visibility: scope }])).toEqual({ valid: false, reason: "visibility" });
    expect(
      evaluate([{ ...record, visibility: scope }], [], { ...insight, visibility: scope }).valid,
    ).toBe(true);
  }
  expect(canFlowTo(owner, { ...owner, ownerId: id(77) })).toBe(false);
  expect(canFlowTo(group, { ...group, groupId: id(78) })).toBe(false);
  expect(canFlowTo(restricted, { ...restricted, policyId: id(79) })).toBe(false);
  expect(canFlowTo(owner, group)).toBe(false);
  expect(EvidenceVisibilitySchema.safeParse({ scope: "private" }).success).toBe(false);
  for (const origin of ["user_private", "user_shared"])
    expect(EvidenceRecordSchema.safeParse({ ...record, origin }).success).toBe(false);
  expect(evaluate([{ ...record, origin: "demo" }]).valid).toBe(false);
});

test("a conflict, correction or revision cannot publish a private source", () => {
  const hidden = { ...record, visibility: owner, origin: "user_private" } as const;
  expect(evaluate([hidden, second], [conflict])).toEqual({ valid: false, reason: "invalid_history" });
  expect(evaluate([hidden, { ...second, corrects: ref(1) }]).valid).toBe(false);
  expect(evaluate([hidden, { ...record, revision: 2 }]).valid).toBe(false);
});

test("AI and calculations require dependencies and versions", () => {
  for (const patch of [
    { supporting: [] },
    { supporting: [ref(3)] },
    { derivation: { kind: "ai" } },
    { derivation: { kind: "calculation", calculationVersion: " " } },
  ])
    expect(DerivedInsightSchema.safeParse({ ...insight, ...patch }).success).toBe(false);
  const ai: EvidenceRecord = {
    ...second,
    origin: "derived_intelligence",
    source: { type: "ai", reference: "fixture", modelVersion: "demo-2" },
    supporting: [ref(1)],
  };
  expect(EvidenceRecordSchema.parse(ai).verification).toBe("unverified");
  expect(EvidenceRecordSchema.safeParse({ ...ai, supporting: [] }).success).toBe(false);
  const derived: DerivedInsight = {
    ...insight,
    derivation: { kind: "ai", modelVersion: "demo-3" },
    supporting: [ref(2)],
  };
  expect(evaluate([record, ai], [], derived).valid).toBe(true);
  expect(evaluate([{ ...record, verification: "withdrawn" }, ai], [], derived)).toEqual({
    valid: false,
    reason: "withdrawn",
  });
  expect(evaluate([{ ...record, visibility: owner }, ai], [], derived).valid).toBe(false);
  expect(evaluate([{ ...record, supporting: [ref(2)] }, ai], [], derived)).toEqual({
    valid: false,
    reason: "cycle",
  });
});

test("geographical community claims support precise minor units", () => {
  const claim = {
    key: "average_rent",
    original: "£950",
    normalised: { status: "known", value: { currency: "GBP", minorUnits: 95000 } },
  };
  const area = {
    ...record,
    origin: "community_public",
    source: { type: "community", reference: "fixture-area" },
    target: { level: "geography", id: id(10) },
    claim,
    verification: "independently_verified",
  };
  expect(EvidenceRecordSchema.parse(area)).toEqual(area);
});

test("calculated records pin source revisions, processing and calculation versions", () => {
  const calculated: EvidenceRecord = {
    ...second,
    origin: "derived_intelligence",
    source: { type: "calculation", reference: "fixture-total", calculationVersion: "v2" },
    supporting: [ref(1)],
    retrievedAt: at(4),
  };
  const derived = { ...insight, supporting: [ref(2)] };
  expect(evaluate([record, calculated], [], derived)).toEqual({ valid: true });
  for (const patch of [
    { processingVersion: " " },
    { source: { type: "calculation", reference: "fixture-total" } },
  ])
    expect(EvidenceRecordSchema.safeParse({ ...calculated, ...patch }).success).toBe(false);
  const updated = { ...record, revision: 2, retrievedAt: at(6) };
  expect(evaluate([record, calculated, updated], [], derived)).toEqual({
    valid: false,
    reason: "changed",
  });
  expect(evaluate([{ ...record, retrievedAt: at(5) }, calculated], [], derived)).toEqual({
    valid: false,
    reason: "invalid_history",
  });
  expect(evaluate([{ ...record, retrievedAt: at(4) }, second], [conflict])).toEqual({
    valid: false,
    reason: "invalid_history",
  });
});

test("support cannot be future dated, synthetic or missing a normalised value", () => {
  expect(evaluate([{ ...record, retrievedAt: at(6) }]).valid).toBe(false);
  expect(
    evaluate([{ ...record, validity: { status: "known", value: { from: at(7), until: at(10) } } }])
      .valid,
  ).toBe(false);
  expect(
    evaluate([{ ...record, claim: { ...record.claim, normalised: { status: "unknown" } } }]),
  ).toEqual({ valid: false, reason: "missing_value" });
  expect(evaluate([{ ...record, origin: "demo" }])).toEqual({ valid: false, reason: "demo" });
});
