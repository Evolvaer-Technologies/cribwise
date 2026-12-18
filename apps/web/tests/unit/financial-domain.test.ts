import { describe, expect, test } from "vitest";
import {
  MoneySchema,
  RentalPriceSchema,
  RecurringExpenseSchema,
  CostEstimateSchema,
  CostRangeSchema,
  TenancyDurationSchema,
  PaymentScheduleSchema,
  UpfrontPaymentSchema,
  allocateContributions,
  convertPeriod,
  householdRent,
  moneyFromDecimal,
  summarizeSchedule,
  offerFromPublicOption,
  priceFromRentalOffer,
  legacyWeeklyRent,
  type PaymentSchedule,
  type RentalPrice,
  type Money,
  type MonetaryValue,
} from "@evolvaer/contracts";
import { oak, mill } from "../fixtures";

const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const gbp = (minorUnits: number): Money => ({ currency: "GBP", minorUnits });
const known = (n: number): MonetaryValue => ({ status: "known", value: gbp(n) });
const unknown = { status: "unknown" } as const;

describe("minor units and annualised comparisons", () => {
  test.each([1.2, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects %s", (amount) => {
    expect(MoneySchema.safeParse(gbp(amount)).success).toBe(false);
  });
  test("rounds decimal input at the last step and supports explicit currency scales", () => {
    expect(moneyFromDecimal("1.005", "GBP", 2)).toEqual(gbp(101));
    expect(moneyFromDecimal("1.00499", "GBP", 2)).toEqual(gbp(100));
    expect(moneyFromDecimal("0.007", "KWD", 3).minorUnits).toBe(7);
    expect(moneyFromDecimal("14.5", "JPY", 0).minorUnits).toBe(15);
    expect(() => moneyFromDecimal("1e3", "GBP", 2)).toThrow();
    expect(() => moneyFromDecimal("9007199254740992", "GBP", 0)).toThrow();
  });
  test("uses 52 weeks, 12 months and direct ratios without rounding intermediate rates", () => {
    expect(convertPeriod(gbp(14200), "week", "month")).toEqual(gbp(61533));
    expect(convertPeriod(gbp(14200), "week", "year")).toEqual(gbp(738400));
    expect(convertPeriod(gbp(90000), "month", "year")).toEqual(gbp(1080000));
    expect(convertPeriod(gbp(90000), "month", "week")).toEqual(gbp(20769));
    expect(convertPeriod(gbp(6), "year", "month")).toEqual(gbp(1));
    expect(convertPeriod(gbp(Number.MAX_SAFE_INTEGER), "month", "month")).toEqual(
      gbp(Number.MAX_SAFE_INTEGER),
    );
    expect(() => convertPeriod(gbp(Number.MAX_SAFE_INTEGER), "week", "year")).toThrow();
    // @ts-expect-error A fixed contract is not a recurring rate.
    expect(() => convertPeriod(gbp(70000), "contract", "week")).toThrow();
  });
});

const price: RentalPrice = {
  amount: known(12345),
  basis: "person",
  source: "advertised",
  period: "contract",
  bills: unknown,
};

test("basis determines which quantity applies without inventing headcounts", () => {
  const counts = { people: 4, rooms: 3 };
  expect(householdRent(price, counts)).toEqual(gbp(49380));
  expect(householdRent({ ...price, basis: "room" }, counts)).toEqual(gbp(37035));
  expect(householdRent({ ...price, basis: "property" }, counts)).toEqual(gbp(12345));
  expect(householdRent({ ...price, basis: "unknown" }, counts)).toBeNull();
  expect(householdRent({ ...price, amount: unknown }, counts)).toBeNull();
  expect(householdRent(price, {})).toBeNull();
  expect(() => householdRent(price, { people: 0 })).toThrow();
});

test("unequal shares conserve every penny with deterministic tie breaking", () => {
  const shares = [1, 2, 3].map((n) => ({ memberId: id(n), weight: n === 1 ? 2 : 1 }));
  const parts = allocateContributions(gbp(10001), shares);
  expect(parts.map((p) => p.amount.minorUnits)).toEqual([5001, 2500, 2500]);
  const equal = shares.slice(1);
  expect(allocateContributions(gbp(1), equal.reverse())).toEqual([
    { memberId: id(3), amount: gbp(0) },
    { memberId: id(2), amount: gbp(1) },
  ]);
  expect(() => allocateContributions(gbp(10), [shares[0], shares[0]])).toThrow();
  expect(() => allocateContributions(gbp(10), [{ memberId: id(1), weight: -1 }])).toThrow();
});

test("ranges and estimates agree on currency and bounds", () => {
  const range = { low: gbp(0), high: gbp(1000) };
  const estimate = {
    amount: unknown,
    basis: "property",
    period: "month",
    source: "estimated",
    range: { status: "known", value: range },
  };
  expect(CostEstimateSchema.parse(estimate)).toEqual(estimate);
  expect(CostEstimateSchema.safeParse({ ...estimate, amount: known(1001) }).success).toBe(false);
  expect(CostRangeSchema.safeParse({ low: gbp(2), high: gbp(1) }).success).toBe(false);
  expect(
    CostRangeSchema.safeParse({ ...range, high: { currency: "USD", minorUnits: 1000 } }).success,
  ).toBe(false);
});

test.each(["advertised", "estimated", "user_reported", "confirmed"])(
  "recurring expense preserves %s provenance",
  (source) => {
    const expense = {
      id: id(1),
      label: "Travel",
      amount: unknown,
      basis: "person",
      period: "month",
      source,
    };
    expect(RecurringExpenseSchema.parse(expense)).toEqual(expense);
    expect(RecurringExpenseSchema.safeParse({ ...expense, period: "contract" }).success).toBe(false);
  },
);

const first = {
  id: id(1),
  label: "First instalment",
  kind: "rent",
  source: "confirmed",
  amount: known(90000),
  dueOn: "2028-01-20",
  start: "2028-02-01",
  endExclusive: "2028-03-01",
} as const;
const last = {
  ...first,
  id: id(2),
  label: "Final instalment",
  dueOn: "2028-03-01",
  start: "2028-03-01",
  endExclusive: "2028-03-16",
  amount: known(42000),
};
const deposit = {
  id: id(3),
  label: "Deposit",
  kind: "deposit",
  amount: known(95000),
  source: "confirmed",
  basis: "property",
  dueOn: "2028-02-01",
} as const;
const fee = {
  ...deposit,
  id: id(4),
  kind: "expense",
  label: "Moving van",
  amount: known(7000),
} as const;
const schedule: PaymentSchedule = {
  currency: "GBP",
  tenancy: { kind: "fixed", start: first.start, endExclusive: last.endExclusive },
  moveIn: first.start,
  bills: { status: "included" },
  payments: [last, deposit, first, fee],
};

test("actual leap-month and partial-month instalments count once and deposits only affect cash", () => {
  const result = summarizeSchedule(schedule);
  expect(result.totalCost).toEqual(known(139000));
  expect(result.cashRequiredByMoveIn).toEqual(known(192000));
  expect(result.refundableDeposits).toEqual(known(95000));
  expect(result.upfront.map((p) => UpfrontPaymentSchema.parse(p).paymentId)).toEqual([
    deposit.id,
    first.id,
    fee.id,
  ]);
  expect(
    summarizeSchedule({ ...schedule, payments: [first, last, { ...deposit, amount: unknown }] }),
  ).toMatchObject({
    totalCost: known(132000),
    cashRequiredByMoveIn: unknown,
    refundableDeposits: unknown,
  });
});

test("periodic tenancies need a bounded schedule and can cover one instalment", () => {
  const periodic = {
    ...schedule,
    tenancy: { kind: "periodic", start: first.start, renewal: "month" },
    payments: [first],
  } as const;
  expect(PaymentScheduleSchema.safeParse(periodic).success).toBe(false);
  const term = PaymentScheduleSchema.parse({ ...periodic, horizonExclusive: first.endExclusive });
  expect(summarizeSchedule(term).totalCost).toEqual(known(90000));
  expect(
    TenancyDurationSchema.safeParse({ kind: "fixed", start: first.start, endExclusive: first.start })
      .success,
  ).toBe(false);
});

test("reject duplicate rent, overlapping intervals, gaps, malformed dates and mixed currencies", () => {
  for (const payments of [
    [first, first, last],
    [first, { ...first, id: id(9) }, last],
    [last],
    [first],
    [first, { ...last, start: "2028-03-02" }],
    [first, { ...last, dueOn: "2028-02-30" }],
    [first, last, { ...fee, amount: { status: "known", value: { currency: "USD", minorUnits: 100 } } }],
  ])
    expect(PaymentScheduleSchema.safeParse({ ...schedule, payments }).success).toBe(false);
});

test.each(["partial", "excluded", "unknown", "unconfirmed", "unavailable", "capped"] as const)(
  "missing additional bills for %s cannot be reported as free",
  (status) => {
    const bills =
      status === "capped" ? { status, cap: known(3500), period: "month" as const } : { status };
    const result = summarizeSchedule({ ...schedule, bills });
    expect(result.totalCost).toEqual(unknown);
    expect(result.cashRequiredByMoveIn).toEqual(unknown);
  },
);

test("only actual overage is payable under a cap", () => {
  const overage = {
    ...first,
    kind: "bills",
    id: id(5),
    amount: known(300),
    endExclusive: last.endExclusive,
    dueOn: "2028-03-20",
  } as const;
  const payments = [...schedule.payments, overage];
  expect(PaymentScheduleSchema.safeParse({ ...schedule, payments }).success).toBe(false);
  const result = summarizeSchedule({
    ...schedule,
    payments,
    bills: { status: "capped", cap: known(5000), period: "month" },
  });
  expect(result.totalCost).toEqual(known(139300));
  expect(result.cashRequiredByMoveIn).toEqual(known(192000));
});

test("comparison adapters leave legacy amounts, basis and missing bills intact", () => {
  const context = { id: id(1), origin: "demo", target: { id: id(2), level: "building" } } as const;
  const option = {
    side: "A",
    displayName: "Demo",
    rent: { amount: 615.33, currency: "GBP", period: "month" },
  } as const;
  const offer = offerFromPublicOption(option, context);
  expect(priceFromRentalOffer(offer, "advertised", 2)).toEqual(
    RentalPriceSchema.parse({
      ...price,
      period: "month",
      basis: "unknown",
      amount: known(61533),
    }),
  );
  expect(priceFromRentalOffer({ ...offer, rent: unknown }, "advertised", 2)).toBeNull();
  expect(legacyWeeklyRent(null)).toBeNull();
  expect(legacyWeeklyRent(oak.rent)).toEqual(gbp(14200));
  expect(legacyWeeklyRent(mill.rent)).toEqual(gbp(12800));
  expect(offer.rent.original).toEqual(option.rent);
});

test("unknown final bills affect the total but do not change earlier cash obligations", () => {
  const bills = { status: "excluded" } as const;
  const later = {
    ...first,
    id: id(5),
    kind: "bills",
    source: "estimated",
    amount: unknown,
    dueOn: "2028-04-01",
    endExclusive: last.endExclusive,
  } as const;
  const payments = [...schedule.payments, later];
  for (const items of [payments, [...payments].reverse()]) {
    expect(summarizeSchedule({ ...schedule, bills, payments: items })).toMatchObject({
      cashRequiredByMoveIn: known(192000),
      totalCost: unknown,
      sources: ["confirmed", "estimated"],
    });
  }
});

test("schedule totals reject overflow rather than returning imprecise persisted amounts", () => {
  expect(() =>
    summarizeSchedule({
      ...schedule,
      payments: [{ ...first, amount: known(Number.MAX_SAFE_INTEGER) }, last],
    }),
  ).toThrow(RangeError);
});
