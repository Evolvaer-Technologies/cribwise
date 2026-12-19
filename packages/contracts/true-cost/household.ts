import { z } from "zod";
import { EntityIdSchema as id } from "../property";
import { MoneySchema, RecurringPeriodSchema, type Money } from "../financial";
import { allocateContributions, moneyFromMinor } from "../money";
import { sumMoney } from "./core";

const fixed = z.strictObject({ memberId: id, amount: MoneySchema });
const weighted = z.strictObject({ memberId: id, basisPoints: z.int().min(0).max(10000) });
const income = z.strictObject({ memberId: id, income: MoneySchema });
export const contributionRule = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("equal"), participants: z.array(id).min(1).optional() }),
  z.strictObject({ kind: z.literal("percentage"), shares: z.array(weighted).min(1) }),
  z.strictObject({
    kind: z.literal("fixed"),
    shares: z.array(fixed).min(1),
    remainder: z.array(id).optional(),
  }),
  z.strictObject({
    kind: z.literal("income"),
    shares: z.array(income).min(1),
    fixed: z.array(fixed).default([]),
  }),
  z.strictObject({ kind: z.literal("personal"), memberId: id }),
]);
export type ContributionRule = z.input<typeof contributionRule>;
export const householdPlan = z.strictObject({
  members: z.array(id).min(1),
  period: RecurringPeriodSchema,
  total: MoneySchema,
  defaultRule: contributionRule.default({ kind: "equal" }),
  expenses: z
    .array(
      z.strictObject({ id, amount: MoneySchema, rule: contributionRule.optional() }).extend({
        category: z.enum(["rent", "bills", "personal", "other"]),
        roomRents: z.array(fixed).min(1).optional(),
      }),
    )
    .min(1),
});
export type HouseholdPlan = z.input<typeof householdPlan>;

function unique(ids: string[]) {
  if (new Set(ids).size !== ids.length) throw Error("Duplicate identifier");
}
export function calculateHouseholdContributions(raw: HouseholdPlan) {
  const { members, total, period, expenses, defaultRule } = householdPlan.parse(raw);
  const { currency } = total;
  unique(members);
  unique(expenses.map((e) => e.id));
  if (
    sumMoney(
      currency,
      expenses.map((e) => e.amount),
    )?.minorUnits !== total.minorUnits
  )
    throw Error("Household expenses do not reconcile");
  const accounts = new Map(members.map((m) => [m, BigInt(0)]));
  const money = (n: bigint) => moneyFromMinor(currency, n);
  const lines = expenses.map((expense) => {
    const { roomRents, amount } = expense;
    if (roomRents && (expense.category !== "rent" || expense.rule))
      throw Error("Room rents replace only the rent rule");
    if (expense.category === "personal" && expense.rule?.kind !== "personal")
      throw Error("Personal expense requires a payer");
    const rule = expense.rule ?? defaultRule;
    let assigned: z.infer<typeof fixed>[] = [];
    let weights: { memberId: string; weight: number }[] = [];
    const equal = (ids: string[]) => ids.map((memberId) => ({ memberId, weight: 1 }));
    if (roomRents) assigned = roomRents;
    else
      switch (rule.kind) {
        case "personal":
          assigned = [{ memberId: rule.memberId, amount }];
          break;
        case "equal":
          weights = equal(rule.participants ?? members);
          break;
        case "percentage":
          if (rule.shares.reduce((n, s) => n + s.basisPoints, 0) !== 10000)
            throw Error("Percentages must total 100");
          weights = rule.shares.map((s) => ({ memberId: s.memberId, weight: s.basisPoints }));
          break;
        case "fixed":
          assigned = rule.shares;
          weights = equal(rule.remainder ?? []);
          break;
        case "income":
          assigned = rule.fixed;
          weights = rule.shares.map((s) => {
            if (s.income.currency !== currency) throw Error("Income currency mismatch");
            return { memberId: s.memberId, weight: s.income.minorUnits };
          });
          break;
      }
    const participants = [...assigned, ...weights].map((p) => p.memberId);
    unique(participants);
    if (participants.some((m) => !accounts.has(m))) throw Error("Unknown participant");
    const fixedTotal = sumMoney(
      currency,
      assigned.map((p) => p.amount),
    )!;
    const remaining = amount.minorUnits - fixedTotal.minorUnits;
    const positive = weights.filter((w) => w.weight > 0);
    if (remaining < 0 || (!positive.length && remaining !== 0))
      throw Error("Contributions do not cover the expense exactly");
    const split = positive.length ? allocateContributions(money(BigInt(remaining)), positive) : [];
    const shares = [
      ...assigned,
      ...split,
      ...weights
        .filter((w) => !w.weight)
        .map(({ memberId }) => ({ memberId, amount: money(BigInt(0)) })),
    ];
    if (
      sumMoney(
        currency,
        shares.map((s) => s.amount),
      )?.minorUnits !== amount.minorUnits
    )
      throw Error("Unbalanced expense");
    for (const share of shares)
      accounts.set(share.memberId, accounts.get(share.memberId)! + BigInt(share.amount.minorUnits));
    return { expenseId: expense.id, shares };
  });
  const contributions = members.map((memberId) => ({
    memberId,
    amount: money(accounts.get(memberId)!),
  }));
  if (
    sumMoney(
      currency,
      contributions.map((s) => s.amount),
    )?.minorUnits !== total.minorUnits
  )
    throw Error("Unbalanced household");
  return { total, period, contributions, lines };
}

// Work from the annual amounts so rounded monthly display values cannot drift apart.
export function splitAnnualTrueCost(
  cost: import("./engine").TrueCostResult,
  options: {
    members: string[];
    rentId: string;
    defaultRule?: ContributionRule;
    roomRents?: z.input<typeof fixed>[];
    rules?: Record<string, ContributionRule>;
  },
) {
  if (!cost.annualisedCost || !cost.normalisedRent || cost.unknownExpenseCategories.length)
    throw Error("Resolve missing costs before sharing");
  const expenses: HouseholdPlan["expenses"] = [
    {
      id: options.rentId,
      category: "rent",
      amount: cost.normalisedRent.annual,
      roomRents: options.roomRents,
    },
  ];
  for (const line of [...cost.confirmedRecurringExpenses, ...cost.estimatedRecurringExpenses]) {
    expenses.push({
      id: line.expense.id,
      amount: line.annual,
      category: line.category === "bills" ? "bills" : "other",
    });
  }
  for (const [key, rule] of Object.entries(options.rules ?? {})) {
    const expense = expenses.find((e) => e.id === key);
    if (!expense) throw Error("Unknown expense rule");
    expense.rule = rule;
  }
  return calculateHouseholdContributions({
    members: options.members,
    period: "year",
    defaultRule: options.defaultRule,
    total: cost.annualisedCost,
    expenses,
  });
}
