import { expect, it } from "vitest";
import { resolveBills, type BillsInput, type Bills } from "@evolvaer/contracts";
const money = (minorUnits: number) => ({ currency: "GBP", minorUnits });
const known = (n: number) => ({ status: "known" as const, value: money(n) });
const id = "00000000-0000-4000-8000-000000000603";
const base = { basis: "property" as const, period: "month" as const, source: "confirmed" as const };
const line = {
  expense: { ...base, amount: known(5000), label: "Power", id },
  category: "electricity" as const,
  evidence: [{ recordId: id, revision: 1 }],
};
function calc(bills: Bills, expenses: BillsInput["expenses"] = [line]) {
  return resolveBills({
    currency: "GBP",
    rent: { ...base, bills, amount: known(90000) },
    expenses,
    inventoryComplete: true,
  });
}
it("distinguishes unknown liability from explicit inclusion or exclusion", () => {
  expect(calc({ status: "included" }).monthlyCost?.minorUnits).toBe(90000);
  expect(calc({ status: "excluded" }).monthlyCost?.minorUnits).toBe(95000);
  expect(calc({ status: "unconfirmed" }).annualisedCost).toBeNull();
  expect(calc({ status: "unconfirmed" }, []).annualisedCost).toBeNull();
  expect(calc({ status: "excluded" }, []).annualisedCost).toBeNull();
  expect(calc({ status: "partial" }).monthlyCost).toBeNull();
  expect(
    calc({ status: "partial" }, [{ ...line, coverage: { status: "included" } }]).monthlyCost?.minorUnits,
  ).toBe(90000);
});
it("charges only the documented partial balance, fair-use overage or explicit excess", () => {
  const partial = { status: "partial" as const };
  const adjusted = (adjustment: BillsInput["expenses"][number]["adjustment"]) =>
    calc(partial, [{ ...line, adjustment }]).monthlyCost?.minorUnits;
  expect(adjusted({ kind: "included_amount", amount: money(2000), note: "Allowance" })).toBe(93000);
  expect(adjusted({ kind: "excess", amount: money(110), note: "Statement" })).toBe(90110);
  expect(
    adjusted({
      kind: "fair_use",
      unit: "kWh",
      limit: 100,
      usage: 112,
      pricePerUnit: money(25),
      note: "Meter",
    }),
  ).toBe(90300);
  expect(() =>
    calc(partial, [
      { ...line, evidence: [], adjustment: { kind: "excess", amount: money(0), note: "Claim" } },
    ]),
  ).toThrow();
});
it("never repeats a shared cap or averages different cap periods", () => {
  const capped = { status: "capped" as const, period: "month" as const, cap: known(4500) };
  expect(calc(capped).monthlyCost?.minorUnits).toBe(90500);
  expect(calc({ ...capped, cap: known(8000) }).monthlyCost?.minorUnits).toBe(90000);
  expect(calc({ ...capped, period: "year" }).annualisedCost).toBeNull();
  const gas = {
    ...line,
    category: "gas" as const,
    expense: { ...line.expense, id: id.slice(0, -1) + "4" },
  };
  expect(calc(capped, [line, gas]).monthlyCost).toBeNull();
  expect(() => calc(capped, [line, { ...gas, category: "bills" }])).toThrow();
});
