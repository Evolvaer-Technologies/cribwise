import { it, expect } from "vitest";
import { financialInsights, type FinancialOption } from "@evolvaer/contracts";
const amount = (minorUnits: number) => ({
  status: "known" as const,
  value: { currency: "GBP", minorUnits },
});
function home(id: string, rent: number, fee: number): FinancialOption {
  return {
    id,
    annualTravelMinutes: rent,
    input: {
      currency: "GBP",
      inventoryComplete: true,
      rent: {
        amount: amount(rent),
        basis: "property",
        period: "month",
        source: "advertised",
        bills: { status: "included" },
      },
      tenancy: { kind: "fixed", start: "2026-01-01", endExclusive: fee ? "2026-07-01" : "2027-01-01" },
      cash: {
        complete: true,
        moveIn: "2026-01-01",
        payments: [
          {
            paymentId: "00000000-0000-4000-8000-000000000001",
            kind: "expense",
            amount: amount(fee),
            dueOn: "2026-01-01",
          },
        ],
      },
      expenses: [],
    },
  };
}
it("separates upfront and recurring winners with signed trade-offs", () => {
  const r = financialInsights([home("a", 90000, 0), home("b", 80000, 25000)]);
  expect(r.lowestUpfront.ids).toEqual(["a"]);
  expect(r.lowestTotal.ids).toEqual(["b"]);
  expect(r.differences[0]).toMatchObject({
    annualMinor: -120000,
    monthlyMinor: -10000,
    annualTravelMinutes: -10000,
    contractDays: -184,
    breakEven: { months: 3, recoveringOption: "b" },
  });
});
it("retains ties and qualifies incomplete comparisons", () => {
  const a = home("a", 90000, 0),
    b = home("b", 90000, 0);
  b.input.inventoryComplete = false;
  const r = financialInsights([a, b]);
  expect(r.lowestAdvertisedRent.ids).toEqual(["a", "b"]);
  expect(r.lowestTotal.complete).toBe(false);
  expect(r.differences[0].annualMinor).toBeNull();
  expect(r.differences[0].breakEven).toBeNull();
  expect(() => financialInsights([a, a])).toThrow();
});
