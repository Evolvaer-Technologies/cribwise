import { it, expect } from "vitest";
import {
  trueCostWithCommute,
  type CommuteJourney,
  type CommutePlan,
  type TrueCostInput,
} from "@evolvaer/contracts";
const leg: CommuteJourney = {
  modes: ["transit"],
  minutes: 20,
  transfers: 0,
  charges: [{ source: "provider_estimate", amount: { currency: "GBP", minorUnits: 200 }, kind: "fare" }],
  timetable: { weekly: { "1": ["08:40", "17:10"] }, source: "user_entered" },
};
const plan: CommutePlan = {
  currency: "GBP",
  weekOf: "2026-02-02",
  destinations: [
    {
      kind: "work",
      days: [1],
      weeksPerYear: 48,
      start: "09:00",
      end: "17:00",
      outbound: leg,
      return: leg,
    },
  ],
};
const id = "00000000-0000-4000-8000-000000000607";
const base: TrueCostInput = {
  currency: "GBP",
  inventoryComplete: true,
  rent: {
    basis: "property",
    period: "month",
    source: "confirmed",
    amount: { status: "known", value: { currency: "GBP", minorUnits: 100000 } },
    bills: { status: "included" },
  },
  expenses: [],
};
it("integrates travel once outside inclusive rent without disclosing shifts", () => {
  const result = trueCostWithCommute(base, plan, id);
  expect(result.monthlyCost?.minorUnits).toBe(101600);
  expect(result.estimatedRecurringExpenses[0].expense.source).toBe("estimated");
  expect(JSON.stringify(result)).not.toMatch(/2026-02-02|08:40|17:10|09:00/);
  expect(() =>
    trueCostWithCommute(
      {
        ...base,
        expenses: [{ category: "commute", expense: result.estimatedRecurringExpenses[0].expense }],
      },
      plan,
      id,
    ),
  ).toThrow();
});
it("never silently budgets an unverified transit journey", () => {
  const result = trueCostWithCommute(
    base,
    { ...plan, destinations: [{ ...plan.destinations[0], return: { ...leg, timetable: undefined } }] },
    id,
  );
  expect(result.monthlyCost).toBeNull();
  expect(result.unknownExpenseCategories).toContain("commute");
});
