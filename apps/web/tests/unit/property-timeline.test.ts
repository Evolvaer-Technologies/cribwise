import { expect, test, vi } from "vitest";
import { propertyTimeline } from "@evolvaer/property-core";
import {
  ObservationCategorySchema,
  type TemporalObservation,
  type EvidenceRecord,
  type TimelineQuery,
} from "@evolvaer/contracts";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const date = (day: number) => "2026-01-" + String(day).padStart(2, "0") + "T00:00:00Z";
const ref = (n: number, revision = 1) => ({ recordId: id(n), revision });
const q: TimelineQuery = {
  scopeId: id(90),
  visibility: { scope: "private", ownerId: id(91) },
  target: { id: id(92), level: "dwelling" },
  category: "heating",
  at: date(10),
  knownAt: date(11),
};
function row(
  n: number,
  day: number,
  value = "electric",
  overrides: Partial<EvidenceRecord> = {},
): TemporalObservation {
  return {
    scopeId: q.scopeId,
    category: q.category,
    sourceId: id(100 + n),
    evidence: {
      id: id(n),
      revision: 1,
      origin: "user_private",
      source: { type: "listing", reference: "sensitive-url" },
      target: q.target,
      targetMatch: "confirmed",
      visibility: q.visibility,
      claim: {
        key: "system",
        original: "sensitive-original",
        normalised: { status: "known", value, original: "raw-string" },
      },
      observedAt: { status: "known", value: date(day) },
      retrievedAt: date(day),
      validity: { status: "known", value: { from: date(day), until: date(15) } },
      verification: "unverified",
      confidence: { dimension: "matching", method: "fixture", score: { status: "unknown" } },
      supporting: [],
      processingVersion: "demo-v1",
      ...overrides,
    },
  };
}
test("late reports, repeated events and independent verification use distinct clocks", () => {
  const old = row(1, 2, "gas", { retrievedAt: date(11), verification: "independently_verified" }),
    newer = row(2, 5);
  const r = propertyTimeline([newer, old, newer], q);
  expect(r.history).toHaveLength(2);
  expect(r.latest?.reference).toEqual(ref(2));
  expect(r.latestIndependentlyVerified?.reference).toEqual(ref(1));
  expect(r.conflicts).toEqual([[ref(2), ref(1)]]);
  expect(propertyTimeline([old, newer], q)).toEqual(r);
  expect(propertyTimeline([old, newer], { ...q, knownAt: date(9) }).history).toHaveLength(1);
  expect(() => propertyTimeline([old, row(1, 2)], q)).toThrow(/replay/);
  expect(JSON.stringify(r)).not.toMatch(/sensitive|raw-string/);
});
test("half-open intervals, unknown validity, unknown observation time and freshness", () => {
  const unknown = row(1, 2, "gas", {
    validity: { status: "unknown" },
    observedAt: { status: "unknown" },
  });
  const a = row(2, 5);
  const r = propertyTimeline([a, unknown], { ...q, at: date(15) });
  expect(r.stale[0].reference).toEqual(ref(2));
  expect(r.latest?.observedAt).toBeNull();
  expect(r.validAt).toEqual([]);
  expect(propertyTimeline([a], { ...q, at: date(5) }).validAt).toHaveLength(1);
  expect(propertyTimeline([a], { ...q, at: date(4) }).latest).toBeNull();
  expect(propertyTimeline([a], { ...q, staleBefore: date(6) }).latest).toBeNull();
  expect(propertyTimeline([{ ...unknown, effectiveFrom: date(8) }], q).validAt).toHaveLength(1);
  expect(propertyTimeline([{ ...unknown, expiresAt: date(8) }], q).stale).toHaveLength(1);
});
test("correction preserves original source history and never creates a physical change", () => {
  const old = row(1, 2, "gas", { verification: "independently_verified" });
  const fixed = row(1, 2, "electric", { revision: 2, retrievedAt: date(7), corrects: ref(1) });
  const r = propertyTimeline([fixed, old], q);
  expect(r.history.map((x) => x.reference)).toEqual([ref(1, 2), ref(1)]);
  expect(r.latest?.value).toEqual({ status: "known", value: "electric" });
  expect(r.latestIndependentlyVerified).toBeNull();
  expect(r.documentedChanges).toEqual([]);
  expect(propertyTimeline([fixed, old], { ...q, knownAt: date(4) }).latest?.reference).toEqual(ref(1));
});
test("supersession only takes effect at the documented change", () => {
  const rows = [row(1, 1, "gas"), row(2, 7, "electric", { supersedes: ref(1) })];
  expect(propertyTimeline(rows, { ...q, at: date(5) }).validAt.map((x) => x.reference)).toEqual([
    ref(1),
  ]);
  const r = propertyTimeline(rows, q);
  expect(r.documentedChanges).toEqual([{ from: ref(1), to: ref(2) }]);
  expect(r.validAt.map((x) => x.reference)).toEqual([ref(2)]);
  expect(r.conflicts).toEqual([]);
});
test("withdrawn contributions cannot be recovered through historical queries", () => {
  const rows = [
    row(1, 2, "private contribution"),
    row(1, 8, "private contribution", { verification: "withdrawn", revision: 2 }),
  ];
  const r = propertyTimeline(rows, q);
  expect(r.withdrawn).toEqual([{ reference: ref(1, 2), retrievedAt: date(8) }]);
  expect(r.history).toEqual([]);
  expect(propertyTimeline(rows, { ...q, knownAt: date(4) }).history).toEqual([]);
  expect(JSON.stringify(r)).not.toContain("private contribution");
});
test("retention uses wall time, deletion leaves no cached results and scopes cannot mix", () => {
  const a = row(1, 2);
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(date(10)));
    expect(
      propertyTimeline([{ ...a, retainUntil: date(9) }], { ...q, knownAt: date(3) }).history,
    ).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
  expect(propertyTimeline([], q).history).toEqual([]);
  for (const change of [
    { scopeId: id(71) },
    { target: { ...q.target, id: id(72) } },
    { visibility: { scope: "private" as const, ownerId: id(73) } },
  ])
    expect(() => propertyTimeline([a], { ...q, ...change })).toThrow(/partition/);
});
test("advertised prices stay in separate comparable series and retain exact minor units", () => {
  const prices = [10101, 10202, 50000].map((minorUnits, i): TemporalObservation => ({
    ...row(i + 1, i + 1, "", {
      claim: {
        key: "rent",
        original: minorUnits,
        normalised: { status: "known", value: { minorUnits, currency: "GBP" } },
      },
    }),
    category: "rental_price",
    pricing: { kind: "advertised", period: i === 2 ? "month" : "week", basis: "room" },
  }));
  const r = propertyTimeline(prices, { ...q, category: "rental_price" });
  expect(r.advertisedRentTrends.map((t) => t.points.map((p) => p.minorUnits))).toEqual([
    [10101, 10202],
    [50000],
  ]);
  expect(JSON.stringify(r)).not.toContain("achieved");
});
test("all categories preserve reported values without inferring a letting", () => {
  for (const category of ObservationCategorySchema.options) {
    const r = propertyTimeline([{ ...row(1, 1, "unavailable"), category }], { ...q, category });
    expect(r.latest?.value).toEqual({ status: "known", value: "unavailable" });
    expect(r.advertisedRentTrends).toEqual([]);
  }
});
test("recorded conflicts respect access, retrieval and resolution times", () => {
  const conflict = {
    id: id(80),
    visibility: q.visibility,
    claims: [ref(1), ref(2)],
    identifiedAt: date(8),
    reason: "private context",
  };
  const rows = [
    row(1, 1, "gas", { validity: { status: "unknown" } }),
    row(2, 2, "electric", { validity: { status: "unknown" } }),
  ];
  expect(propertyTimeline(rows, q, [conflict]).conflicts).toEqual([conflict.claims]);
  expect(propertyTimeline(rows, { ...q, knownAt: date(7) }, [conflict]).conflicts).toEqual([]);
  expect(
    propertyTimeline(rows, q, [
      {
        ...conflict,
        resolution: {
          id: id(81),
          resolvedBy: id(82),
          resolvedAt: date(9),
          rationale: "review",
          outcome: { kind: "selected", selected: ref(2) },
        },
      },
    ]).conflicts,
  ).toEqual([]);
  expect(() => propertyTimeline(rows, q, [{ ...conflict, visibility: { scope: "public" } }])).toThrow(
    /partition/,
  );
});
test("unmatched records and deleted reference targets stay out of projections", () => {
  const a = row(2, 2, "new", { corrects: ref(1) });
  const b = row(1, 1, "old", { targetMatch: "rejected" });
  const r = propertyTimeline([a, b], q);
  expect(r.history).toHaveLength(1);
  expect(r.latest?.corrects).toBeUndefined();
  expect(propertyTimeline([a], q)).toEqual(r);
});
