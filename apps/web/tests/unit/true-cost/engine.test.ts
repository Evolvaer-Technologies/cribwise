import { it, expect } from "vitest";
import { calculateTrueCost, type TrueCostInput, type PaymentSchedule } from "@evolvaer/contracts";
import { oak, mill } from "../../fixtures";
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const known = (minorUnits: number) => ({
  status: "known" as const,
  value: { currency: "GBP", minorUnits },
});
const base = { basis: "property" as const, source: "confirmed" as const };
const start = "2028-02-01",
  endExclusive = "2028-03-16";
const included = { status: "included" as const };
const fixed = { kind: "fixed" as const, start, endExclusive };
const input: TrueCostInput = {
  currency: "GBP",
  inventoryComplete: true,
  rent: { ...base, period: "month", bills: included, amount: known(90000) },
  expenses: [],
};
const first = {
  id: id(1),
  label: "First",
  kind: "rent" as const,
  dueOn: "2028-01-20",
  start,
  endExclusive: "2028-03-01",
  amount: known(90000),
  source: "confirmed" as const,
};
const last = {
  ...first,
  id: id(2),
  dueOn: first.endExclusive,
  start: first.endExclusive,
  endExclusive,
  amount: known(42000),
};
const schedule: PaymentSchedule = {
  currency: "GBP",
  tenancy: fixed,
  bills: included,
  moveIn: start,
  payments: [
    first,
    last,
    { ...base, id: id(3), kind: "deposit", label: "Deposit", dueOn: start, amount: known(95000) },
    { ...base, id: id(4), kind: "expense", label: "Moving", dueOn: start, amount: known(7000) },
  ],
};
it("uses actual leap-month schedules without adding first rent twice", () => {
  const r = calculateTrueCost({ ...input, schedule });
  expect(r.contractCost?.minorUnits).toBe(139000);
  expect(r.annualisedCost?.minorUnits).toBe(1080000);
  expect(r.upfrontCashRequirement?.minorUnits).toBe(192000);
  expect(r.refundableDeposit?.minorUnits).toBe(95000);
  expect(r.calculationVersion).toBe("true-cost-v1");
  expect(() =>
    calculateTrueCost({ ...input, schedule, cash: { moveIn: start, complete: true, payments: [] } }),
  ).toThrow();
  expect(() => calculateTrueCost({ ...input, schedule: { ...schedule, payments: [first] } })).toThrow();
});
it("keeps periodic horizons distinct from contractual totals", () => {
  const tenancy = { kind: "periodic" as const, start, renewal: "month" as const };
  const r = calculateTrueCost({
    ...input,
    schedule: { ...schedule, tenancy, horizonExclusive: endExclusive },
  });
  expect(r.contractCost).toBeNull();
  expect(r.horizonCost?.minorUnits).toBe(139000);
  expect(calculateTrueCost({ ...input, tenancy }).horizonCost).toBeNull();
});
it.each([
  [oak, 724200],
  [mill, 642400],
] as const)("preserves $name term arithmetic and separates deposits", (home, total) => {
  const end = new Date(Date.parse(start) + home.weeks * 7 * 86400000).toISOString().slice(0, 10);
  const bills = home.bills ? { status: "excluded" as const } : included;
  const r = calculateTrueCost({
    ...input,
    tenancy: { ...fixed, endExclusive: end },
    rent: { ...base, period: "week", bills, amount: known(home.rent * 100) },
    expenses: home.bills
      ? [
          {
            category: "bills",
            expense: {
              ...base,
              id: id(1),
              label: "Bills",
              period: "week",
              amount: known(home.bills * 100),
            },
          },
        ]
      : [],
    cash: {
      moveIn: start,
      complete: true,
      payments: [
        { paymentId: id(2), kind: "rent", dueOn: start, amount: known(home.rent * 100) },
        { paymentId: id(3), kind: "deposit", dueOn: start, amount: known(home.deposit! * 100) },
      ],
    },
  });
  expect(r.contractCost?.minorUnits).toBe(total);
  expect(r.upfrontCashRequirement?.minorUnits).toBe((home.deposit! + home.rent) * 100);
});
it("will not infer a partial month or missing expenses", () => {
  const r = calculateTrueCost({
    ...input,
    tenancy: fixed,
    cash: { moveIn: start, complete: true, payments: [] },
  });
  expect(r.contractCost).toBeNull();
  const unknown = calculateTrueCost({ ...input, inventoryComplete: false, schedule });
  expect(unknown.contractCost).toBeNull();
  expect(unknown.monthlyCost).toBeNull();
  expect(unknown.upfrontCashRequirement).toBeNull();
});
it("uses mapped bill instalments in place of estimated rates", () => {
  const bills = { status: "excluded" as const };
  const data: TrueCostInput = {
    ...input,
    rent: { ...input.rent, bills },
    expenses: [
      {
        category: "water",
        expense: { ...base, id: id(9), label: "Water", period: "month", amount: known(2400) },
      },
    ],
    schedule: {
      ...schedule,
      bills,
      payments: [first, last, { ...first, id: id(5), kind: "bills", endExclusive, amount: known(3000) }],
    },
  };
  expect(() => calculateTrueCost(data)).toThrow();
  const r = calculateTrueCost({ ...data, scheduledExpenseIds: [id(9)] });
  expect(r.monthlyCost?.minorUnits).toBe(92400);
  expect(r.contractCost?.minorUnits).toBe(135000);
  expect(r.upfrontCashRequirement?.minorUnits).toBe(93000);
});
it("uses a fixed-contract price exactly and leaves an unknown deposit out of cost", () => {
  const r = calculateTrueCost({
    ...input,
    tenancy: fixed,
    rent: { ...input.rent, period: "contract", amount: known(111111) },
    cash: {
      moveIn: start,
      complete: true,
      payments: [{ paymentId: id(1), kind: "deposit", amount: { status: "unknown" }, dueOn: start }],
    },
  });
  expect(r.contractCost?.minorUnits).toBe(111111);
  expect(r.upfrontCashRequirement).toBeNull();
});
it("rejects contradictory coverage and reusing a recurring expense as a one-off", () => {
  const bills = { status: "capped" as const, period: "month" as const, cap: known(300) };
  expect(() =>
    calculateTrueCost({
      ...input,
      rent: { ...input.rent, bills },
      schedule: { ...schedule, bills: { ...bills, cap: known(400) } },
    }),
  ).toThrow(/caps disagree/);
  expect(() =>
    calculateTrueCost({
      ...input,
      schedule,
      expenses: [
        {
          category: "parking",
          expense: { ...base, id: id(4), amount: known(100), label: "Parking", period: "year" },
        },
      ],
    }),
  ).toThrow(/one-off/);
});
it("keeps unscheduled bills separate and flags unknown contractual payments", () => {
  const r = calculateTrueCost({
    ...input,
    schedule: { ...schedule, payments: [first, { ...last, amount: { status: "unknown" } }] },
  });
  expect(r.unknownPayments).toEqual([{ paymentId: last.id, kind: "rent" }]);
  expect(r.contractCost).toBeNull();
  expect(r.upfrontCashRequirement?.minorUnits).toBe(90000);
  expect(r.monthlyCost?.minorUnits).toBe(90000);
});
