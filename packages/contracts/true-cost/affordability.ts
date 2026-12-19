import { z } from "zod";
import { CurrencySchema, MoneySchema } from "../financial";
import { sumMoney } from "./core";

const optionalAmount = MoneySchema.nullish();
export const affordabilityInput = z.strictObject({
  currency: CurrencySchema,
  takeHome: optionalAmount,
  housing: optionalAmount,
  contribution: optionalAmount,
  commitments: optionalAmount,
  savingsGoal: optionalAmount,
});

// All amounts are monthly. An explicit personal share replaces the household cost.
export function personalAffordability(raw: z.input<typeof affordabilityInput>) {
  const input = affordabilityInput.parse(raw);
  const { currency, takeHome, commitments, savingsGoal } = input;
  const share = input.contribution === undefined ? input.housing : input.contribution;
  for (const value of [takeHome, commitments, savingsGoal, share, input.housing])
    if (value && value.currency !== currency) throw Error("Mixed currencies");
  const missing = Object.entries({ takeHome, housing: share, commitments, savingsGoal })
    .filter(([, value]) => !value)
    .map(([key]) => key);
  const planned = sumMoney(currency, [share ?? null, commitments ?? null, savingsGoal ?? null]);
  const remaining =
    takeHome && planned ? { currency, minorUnits: takeHome.minorUnits - planned.minorUnits } : null;
  const income = BigInt(takeHome?.minorUnits ?? 0);
  const ratio =
    share && income > BigInt(0)
      ? (BigInt(share.minorUnits) * BigInt(10000) + income / BigInt(2)) / income
      : null;
  if (ratio !== null && ratio > BigInt(Number.MAX_SAFE_INTEGER)) throw RangeError("Ratio overflow");
  return { remaining, housingBasisPoints: ratio === null ? null : Number(ratio), missing };
}
