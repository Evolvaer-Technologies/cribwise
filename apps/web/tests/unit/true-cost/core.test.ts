import { it, expect } from "vitest";
import { sumMoney, normaliseCosts, moneyFromDecimal } from "@evolvaer/contracts";
const gbp = (minorUnits: number) => ({ currency: "GBP", minorUnits });
it("aggregates exact inputs before rounding each view independently", () => {
  const price = { amount: gbp(1), period: "week" as const };
  expect(normaliseCosts("GBP", [price, price])).toEqual({
    weekly: gbp(2),
    monthly: gbp(9),
    annual: gbp(104),
  });
  expect(normaliseCosts("GBP", [{ period: "year", amount: gbp(6) }]).monthly).toEqual(gbp(1));
  expect(sumMoney("GBP", [gbp(0), null])).toBeNull();
  expect(sumMoney("GBP", [moneyFromDecimal("0.005", "GBP", 2), gbp(0)])).toEqual(gbp(1));
});
it("validates currencies, scales and overflow", () => {
  for (const n of [-1, 1.2, Infinity, NaN]) expect(() => sumMoney("GBP", [gbp(n)])).toThrow();
  expect(() => sumMoney("GBP", [gbp(Number.MAX_SAFE_INTEGER), gbp(1)])).toThrow();
  expect(() => sumMoney("GBP", [null, { currency: "USD", minorUnits: 1 }])).toThrow();
});
it("uses the complete fixed price over calendar months or term weeks", () => {
  const line = { amount: gbp(60000), period: "contract" as const };
  expect(() => normaliseCosts("GBP", [line])).toThrow();
  const fixed = { kind: "fixed" as const, start: "2028-01-01", endExclusive: "2028-07-01" };
  expect(normaliseCosts("GBP", [line], fixed).monthly).toEqual(gbp(10000));
  expect(normaliseCosts("GBP", [line], { ...fixed, endExclusive: "2028-01-15" }).weekly).toEqual(
    gbp(30000),
  );
});
