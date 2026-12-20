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
const periods = { week: 52, month: 12, year: 1 };
export function normaliseCosts(currency: string, lines: readonly CostRate[], term?: TenancyDuration) {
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
  // Calendar-aligned terms use exact months. Otherwise use the 52-week comparison year.
  const denominator = BigInt(units?.months ?? units?.days ?? 1);
  const annual = recurring * denominator + fixed * BigInt(units?.months ? 12 : 364);
  const view = (period: Exclude<PricePeriod, "contract">) =>
    roundCost(currency, annual, denominator * BigInt(periods[period]));
  return { weekly: view("week"), monthly: view("month"), annual: view("year") };
}
