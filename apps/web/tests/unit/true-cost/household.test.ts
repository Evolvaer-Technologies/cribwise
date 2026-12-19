import { it, expect } from "vitest";
import {
  calculateHouseholdContributions as calculate,
  type HouseholdPlan,
  type ContributionRule,
} from "@evolvaer/contracts";
const id = (i: number) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const [a, b, c] = [id(1), id(2), id(3)];
const cash = (minorUnits: number) => ({ currency: "GBP", minorUnits });
const share = (memberId: string, n: number) => ({ memberId, amount: cash(n) });
const rent = { id: id(4), category: "rent" as const, amount: cash(10001) };
const plan: HouseholdPlan = {
  members: [a, b, c],
  period: "month",
  expenses: [rent],
  total: rent.amount,
};
const amounts = (defaultRule: ContributionRule) =>
  calculate({ ...plan, defaultRule }).contributions.map((x) => x.amount.minorUnits);
it("conserves every penny with stable ties even if participants reorder", () => {
  expect(amounts({ kind: "equal", participants: [c, a, b] })).toEqual([3334, 3334, 3333]);
  expect(
    amounts({
      kind: "percentage",
      shares: [
        { memberId: b, basisPoints: 5000 },
        { memberId: a, basisPoints: 5000 },
        { memberId: c, basisPoints: 0 },
      ],
    }),
  ).toEqual([5001, 5000, 0]);
  expect(amounts({ kind: "fixed", shares: [share(c, 3000)], remainder: [b, a] })).toEqual([
    3501, 3500, 3000,
  ]);
});
it("supports undisclosed income with agreed fixed contributions and redacts inputs", () => {
  const rule: ContributionRule = {
    kind: "income",
    fixed: [share(c, 1001)],
    shares: [
      { memberId: a, income: cash(123456) },
      { memberId: b, income: cash(246912) },
    ],
  };
  expect(amounts(rule)).toEqual([3000, 6000, 1001]);
  expect(JSON.stringify(calculate({ ...plan, defaultRule: rule }))).not.toMatch(/income|123456|246912/);
});
it("combines room rents, shared bills and personal expenses", () => {
  const result = calculate({
    ...plan,
    total: cash(11008),
    expenses: [
      { ...rent, roomRents: [share(a, 4000), share(b, 4000), share(c, 2001)] },
      {
        id: id(5),
        category: "bills",
        amount: cash(1000),
        rule: { kind: "equal", participants: [a, b] },
      },
      { id: id(6), category: "personal", amount: cash(7), rule: { kind: "personal", memberId: c } },
    ],
  });
  expect(result.contributions.map((s) => s.amount.minorUnits)).toEqual([4500, 4500, 2008]);
});
it("rejects missing money, duplicated costs, invalid member references and unbalanced rules", () => {
  for (const rule of [
    { kind: "equal", participants: [a, a] },
    { kind: "personal", memberId: id(9) },
    { kind: "fixed", shares: [share(a, 1)] },
    { kind: "fixed", shares: [share(a, 10002)], remainder: [b] },
    { kind: "percentage", shares: [{ memberId: a, basisPoints: 9999 }] },
    { kind: "income", shares: [{ memberId: a, income: cash(0) }] },
  ] satisfies ContributionRule[])
    expect(() => amounts(rule)).toThrow();
  expect(() => calculate({ ...plan, total: cash(10) })).toThrow();
  expect(() => calculate({ ...plan, expenses: [rent, rent], total: cash(20002) })).toThrow();
  expect(() =>
    calculate({ ...plan, expenses: [{ ...rent, amount: { ...rent.amount, currency: "USD" } }] }),
  ).toThrow();
  expect(() => calculate({ ...plan, expenses: [{ ...rent, category: "personal" }] })).toThrow();
});
