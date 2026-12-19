import { it, expect } from "vitest";
import { calculateTrueCost, splitAnnualTrueCost, type TrueCostInput } from "@evolvaer/contracts";
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const rate = {
  basis: "property" as const,
  source: "confirmed" as const,
  period: "week" as const,
  amount: { status: "known" as const, value: { currency: "GBP", minorUnits: 10001 } },
};
const plan: TrueCostInput = {
  currency: "GBP",
  rent: { ...rate, bills: { status: "excluded" } },
  inventoryComplete: true,
  expenses: [{ category: "electricity", expense: { ...rate, id: id(5), label: "Power" } }],
};
it("splits annual true costs without reusing rounded monthly totals or multiplying included bills", () => {
  const options = {
    members: [id(1), id(2)],
    rentId: id(3),
    rules: { [id(5)]: { kind: "personal" as const, memberId: id(2) } },
  };
  const split = splitAnnualTrueCost(calculateTrueCost(plan), options);
  expect(split.total.minorUnits).toBe(1040104);
  expect(split.contributions.map((c) => c.amount.minorUnits)).toEqual([260026, 780078]);
  const included = calculateTrueCost({ ...plan, rent: { ...plan.rent, bills: { status: "included" } } });
  expect(splitAnnualTrueCost(included, { ...options, rules: {} }).total.minorUnits).toBe(520052);
  expect(() => splitAnnualTrueCost(included, options)).toThrow();
  expect(() =>
    splitAnnualTrueCost(calculateTrueCost({ ...plan, inventoryComplete: false }), options),
  ).toThrow();
});
