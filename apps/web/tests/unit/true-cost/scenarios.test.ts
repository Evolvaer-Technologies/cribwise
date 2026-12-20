import { expect, it } from "vitest";
import {
  evaluateCostScenarios as evaluate,
  type TrueCostInput,
  type CostUncertainty,
} from "@evolvaer/contracts";
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const gbp = (minorUnits: number) => ({ currency: "GBP", minorUnits });
const known = (n: number) => ({ status: "known" as const, value: gbp(n) });
const line = (n: number): TrueCostInput["expenses"][number] => ({
  category: "parking",
  expense: {
    id: id(n),
    amount: known(500),
    basis: "property",
    source: "estimated",
    period: "month",
    label: "Permit",
  },
});
const input: TrueCostInput = {
  currency: "GBP",
  inventoryComplete: true,
  rent: {
    period: "month",
    source: "confirmed",
    basis: "property",
    amount: known(90000),
    bills: { status: "included" },
  },
  expenses: [line(1)],
};
const range = (n: number, high = 800): CostUncertainty => ({
  kind: "range",
  id: id(n),
  assumption: "Alternative permit prices",
  range: { low: gbp(0), high: gbp(high) },
});
const conflict: CostUncertainty = {
  kind: "conflict",
  id: id(1),
  assumption: "Different quotes",
  claims: [1, 2].map((n) => ({ amount: gbp(n * 500), evidence: { recordId: id(n), revision: 1 } })),
};

it("distinguishes confirmed costs and ranks the annual effect of each range", () => {
  const result = evaluate({ ...input, expenses: [line(1), line(2), line(3)] }, [
    range(1),
    range(2, 1000),
  ]);
  expect(result.knownSubtotal?.monthly).toEqual(gbp(90000));
  expect([result.low, result.central, result.high].map((s) => s.estimatedTotal?.monthly)).toEqual(
    [90000 + 500, 91500, 92300].map(gbp),
  );
  expect(result.sensitivity).toEqual([
    { id: id(2), annualImpact: gbp(12000) },
    { id: id(1), annualImpact: gbp(9600) },
  ]);
  expect(result.pointEstimates).toEqual([id(3)]);
});
it("withholds every total when inventory is incomplete or a cost is missing", () => {
  for (const partial of [
    { ...input, inventoryComplete: false },
    { ...input, rent: { ...input.rent, amount: { status: "unknown" as const } } },
  ]) {
    const r = evaluate(partial, [range(1)]);
    expect(r.unknownExpenseCategories).toHaveLength(1);
    for (const s of [r.low, r.central, r.high]) {
      expect(s.estimatedTotal).toBeNull();
      expect(s.pricedSubtotal).not.toBeNull();
    }
  }
});
it("keeps both claims and recalculates independently after confirmation", () => {
  const r = evaluate(input, [conflict]);
  expect(r.evidence).toHaveLength(2);
  expect(r.central.estimatedTotal).toBeNull();
  expect(r.central.pricedSubtotal?.monthly).toEqual(gbp(90000));
  expect(r.unknownExpenseCategories).toEqual(["parking"]);
  const updated = evaluate({
    ...input,
    expenses: [
      { ...line(1), expense: { ...line(1).expense, source: "confirmed", amount: known(1000) } },
    ],
  });
  expect(updated.knownSubtotal?.monthly).toEqual(gbp(91000));
  expect(updated.high.estimatedTotal?.annual).toEqual(gbp(1092000));
  expect(evaluate(input).central.estimatedTotal?.monthly).toEqual(gbp(90500));
});
it("applies a cap before measuring sensitivity", () => {
  const r = evaluate(
    {
      ...input,
      expenses: [
        {
          ...line(1),
          category: "gas",
          coverage: { status: "capped", cap: known(600), period: "month" },
        },
      ],
    },
    [range(1)],
  );
  expect(r.central.estimatedTotal?.monthly).toEqual(gbp(90000));
  expect(r.sensitivity[0].annualImpact).toEqual(gbp(2400));
});
it("normalises weekly per-person rent before comparing scenarios", () => {
  const r = evaluate(
    {
      ...input,
      expenses: [],
      counts: { people: 2 },
      rent: { ...input.rent, basis: "person", period: "week", source: "advertised", amount: known(501) },
    },
    [{ ...range(1), id: "rent" }],
  );
  expect(r.knownSubtotal).toBeNull();
  expect(r.central.estimatedTotal?.monthly).toEqual(gbp(4342));
  expect(r.sensitivity[0].annualImpact).toEqual(gbp(83200));
});
it("handles extreme bounds exactly and rejects unsafe totals", () => {
  expect(evaluate(input, [range(1, 100000000000000)]).high.estimatedTotal?.annual).toEqual(
    gbp(1200000001080000),
  );
  expect(() => evaluate(input, [range(1, Number.MAX_SAFE_INTEGER)])).toThrow();
});
it("rejects inconsistent inputs", () => {
  for (const invalid of [
    [range(1, 499)],
    [range(2)],
    [range(1), conflict],
    [{ ...range(1), id: "rent" }],
    [{ ...conflict, claims: [conflict.claims[0], conflict.claims[0]] }],
  ])
    expect(() => evaluate(input, invalid)).toThrow();
});
