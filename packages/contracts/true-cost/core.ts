import { ukPeriods } from "../uk-market";
import { z } from "zod";
import {
  CurrencySchema,
  MoneySchema,
  PricePeriodSchema,
  TenancyDurationSchema,
  type Money,
  type PricePeriod,
  type TenancyDuration,
} from "../financial";
import { moneyFromMinor } from "../money";

export const householdCounts = z.strictObject({
  people: z.int().positive().optional(),
  rooms: z.int().positive().optional(),
});
export const costRate = z.strictObject({ amount: MoneySchema, period: PricePeriodSchema });
export type CostRate = z.infer<typeof costRate>;

export function sumMoney(currency: string, amounts: readonly (Money | null)[]): Money | null {
  CurrencySchema.parse(currency);
  let total = BigInt(0),
    missing = false;
  for (const amount of amounts) {
    if (amount === null) {
      missing = true;
      continue;
    }
    if (MoneySchema.parse(amount).currency !== currency) throw Error("Mixed currencies");
    total += BigInt(amount.minorUnits);
  }
  return missing ? null : moneyFromMinor(currency, total);
}

export function roundCost(currency: string, n: bigint, d: bigint) {
  if (n < BigInt(0) || d <= BigInt(0)) throw RangeError("Invalid cost ratio");
  return moneyFromMinor(currency, (n + d / BigInt(2)) / d);
}
export function termUnits(input: TenancyDuration) {
  const term = TenancyDurationSchema.parse(input);
  if (term.kind === "periodic") return null;
  const start = new Date(term.start),
    end = new Date(term.endExclusive);
  const months =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
  return {
    days: (end.getTime() - start.getTime()) / 86400000,
    months: start.getUTCDate() === end.getUTCDate() ? months : null,
  };
}

export function normaliseCosts(currency: string, lines: readonly CostRate[], term?: TenancyDuration) {
  return normaliseScheduledCosts(currency,lines,ukPeriods,term);
}

const comparisonSchedule = z.strictObject({
  week:z.int().positive().max(366),
  month:z.int().positive().max(366),
  year:z.literal(1),
});
export function normaliseScheduledCosts(currency:string, lines:readonly CostRate[],
  schedule:z.infer<typeof comparisonSchedule>, term?:TenancyDuration) {
  const periods = comparisonSchedule.parse(schedule);
  CurrencySchema.parse(currency);
  const units = term && termUnits(term);
  let recurring = BigInt(0),
    fixed = BigInt(0);
  for (const input of lines) {
    const { amount, period } = costRate.parse(input);
    if (amount.currency !== currency) throw Error("Mixed currencies");
    if (period === "contract") {
      if (!units) throw Error("Contract prices require fixed dates");
      fixed += BigInt(amount.minorUnits);
    } else recurring += BigInt(amount.minorUnits) * BigInt(periods[period]);
  }
  // Calendar-aligned terms use exact months. Otherwise use the configured comparison year.
  const denominator = BigInt(units?.months ?? units?.days ?? 1);
  const annual = recurring * denominator + fixed * BigInt(units?.months ? periods.month : periods.week * 7);
  const view = (period: Exclude<PricePeriod, "contract">) =>
    roundCost(currency, annual, denominator * BigInt(periods[period]));
  return { weekly: view("week"), monthly: view("month"), annual: view("year") };
}
