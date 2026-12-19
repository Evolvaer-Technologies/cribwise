import { it, expect } from "vitest";
import { aggregateRecurring, type RecurringInput } from "@evolvaer/contracts";
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const amount = { status: "known" as const, value: { currency: "GBP", minorUnits: 1000 } };
const base = {
  amount,
  period: "month" as const,
  source: "confirmed" as const,
  basis: "property" as const,
};
const input: RecurringInput = {
  currency: "GBP",
  inventoryComplete: true,
  rent: { ...base, period: "week", bills: { status: "excluded" } },
  expenses: (
    ["electricity", "gas", "water", "council_tax", "broadband", "parking", "other"] as const
  ).map((category, i) => ({
    category,
    expense: { ...base, label: category, id: id(i), source: i ? "estimated" : "confirmed" },
    evidence: [{ recordId: id(50), revision: 1 }],
  })),
};
it("combines all categories once and retains provenance", () => {
  const r = aggregateRecurring(input);
  expect(r.annualisedCost?.minorUnits).toBe(136000);
  expect(r.monthlyCost?.minorUnits).toBe(11333);
  expect(r.confirmedRecurringExpenses).toHaveLength(1);
  expect(r.estimatedRecurringExpenses).toHaveLength(6);
  expect(r.evidence).toHaveLength(1);
  expect(() =>
    aggregateRecurring({ ...input, expenses: [...input.expenses, input.expenses[0]] }),
  ).toThrow();
});
it("unknown charges leave only the known subtotal", () => {
  const line = input.expenses[0];
  const result = aggregateRecurring({
    ...input,
    expenses: [{ ...line, expense: { ...line.expense, amount: { status: "unknown" } } }],
  });
  expect(result.unknownExpenseCategories).toEqual(["electricity"]);
  expect(result.monthlyCost).toBeNull();
  expect(result.knownSubtotal?.annual.minorUnits).toBe(52000);
  expect(aggregateRecurring({ ...input, inventoryComplete: false }).annualisedCost).toBeNull();
});
it("requires counts for household pricing and never scales property amounts", () => {
  const perRoom = { ...input, rent: { ...input.rent, basis: "room" as const } };
  expect(aggregateRecurring(perRoom).monthlyCost).toBeNull();
  expect(aggregateRecurring({ ...perRoom, counts: { rooms: 2 } }).annualisedCost?.minorUnits).toBe(
    188000,
  );
});
