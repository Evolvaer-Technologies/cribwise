import { it, expect } from "vitest";
import { personalAffordability as assess } from "@evolvaer/contracts";
const currency = "GBP",
  m = (minorUnits: number) => ({ currency, minorUnits });
const base = {
  currency,
  takeHome: m(300000),
  housing: m(310000),
  commitments: m(30000),
  savingsGoal: m(20000),
};
it("replaces household rent with the personal contribution and preserves deficits", () => {
  expect(assess({ ...base, contribution: m(100000) })).toEqual({
    remaining: m(150000),
    housingBasisPoints: 3333,
    missing: [],
  });
  expect(assess(base).remaining).toEqual(m(-60000));
});
it("distinguishes absent inputs, zero income and unknown shares", () => {
  expect(assess({ currency }).remaining).toBeNull();
  expect(assess({ ...base, contribution: null }).remaining).toBeNull();
  expect(assess({ ...base, takeHome: m(0) }).housingBasisPoints).toBeNull();
  expect(assess({ ...base, savingsGoal: undefined }).remaining).toBeNull();
  expect(() => assess({ ...base, housing: { currency: "USD", minorUnits: 1 } })).toThrow();
});
