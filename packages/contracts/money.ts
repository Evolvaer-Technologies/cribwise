import { ukPeriods } from "./uk-market";
import { rentSchedule, type RentPeriod } from "./markets";
import { z } from "zod";
import { EntityIdSchema } from "./property";
import {
  CurrencySchema,
  MoneySchema,
  RecurringPeriodSchema,
  RentalPriceSchema,
  type HouseholdContribution,
  type Money,
  type RecurringPeriod,
  type RentalPrice,
} from "./financial";

const two = BigInt(2);


export function moneyFromMinor(currency: string, minorUnits: bigint): Money {
  if (minorUnits < BigInt(0) || minorUnits > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Amount outside safe minor-unit range");
  }
  return MoneySchema.parse({ currency, minorUnits: Number(minorUnits) });
}

// Non-negative rational, nearest minor unit with ties rounded up.
function rounded(numerator: bigint, denominator: bigint) {
  return (two * numerator + denominator) / (two * denominator);
}

export function moneyFromDecimal(decimal: string, currency: string, minorDigits: number): Money {
  CurrencySchema.parse(currency);
  z.int().min(0).max(6).parse(minorDigits);
  z.string()
    .max(80)
    .regex(/^\d+(?:\.\d+)?$/)
    .parse(decimal);
  const [whole, fraction = ""] = decimal.split(".");
  const digits = BigInt(whole + fraction);
  return moneyFromMinor(
    currency,
    rounded(digits * BigInt(10) ** BigInt(minorDigits), BigInt(10) ** BigInt(fraction.length)),
  );
}

// Always convert directly from the advertised rate. Rounded display rates are lossy.
export function convertPeriod(amount: Money, from: RecurringPeriod, to: RecurringPeriod): Money {
  return convertRentRate(amount, RecurringPeriodSchema.parse(from), RecurringPeriodSchema.parse(to), ukPeriods)!;
}

export function convertRentRate(amount: Money, from: RentPeriod, to: RentPeriod,
  schedule: Partial<Record<RentPeriod,number>>): Money | null {
  const { currency, minorUnits } = MoneySchema.parse(amount);
  const periods = rentSchedule.parse(schedule);
  const source = periods[from], target = periods[to];
  if (!source || !target) return null;
  return moneyFromMinor(currency, rounded(BigInt(minorUnits) * BigInt(source), BigInt(target)));
}

export function householdRent(
  price: RentalPrice,
  counts: { people?: number; rooms?: number },
): Money | null {
  const { amount, basis } = RentalPriceSchema.parse(price);
  if (amount.status !== "known" || basis === "unknown") return null;
  const count = basis === "property" ? 1 : basis === "room" ? counts.rooms : counts.people;
  if (count === undefined) return null;
  return moneyFromMinor(
    amount.value.currency,
    BigInt(amount.value.minorUnits) * BigInt(z.int().positive().parse(count)),
  );
}

const sharesSchema = z
  .array(z.strictObject({ memberId: EntityIdSchema, weight: z.int().positive() }))
  .min(1)
  .refine(
    (items) => new Set(items.map((item) => item.memberId)).size === items.length,
    "Duplicate household member",
  );

// Largest remainders receive leftover minor units. Stable ID order breaks ties.
export function allocateContributions(
  total: Money,
  shares: z.infer<typeof sharesSchema>,
): HouseholdContribution[] {
  const { currency, minorUnits } = MoneySchema.parse(total);
  const members = sharesSchema.parse(shares);
  const denominator = members.reduce((sum, member) => sum + BigInt(member.weight), BigInt(0));
  const parts = members.map(({ memberId, weight }) => {
    const numerator = BigInt(minorUnits) * BigInt(weight);
    return { memberId, base: numerator / denominator, remainder: numerator % denominator };
  });
  const remaining = BigInt(minorUnits) - parts.reduce((sum, part) => sum + part.base, BigInt(0));
  const ranked = [...parts].sort((a, b) =>
    a.remainder === b.remainder
      ? a.memberId < b.memberId
        ? -1
        : a.memberId > b.memberId
          ? 1
          : 0
      : a.remainder > b.remainder
        ? -1
        : 1,
  );
  for (let i = 0; i < Number(remaining); i++) ranked[i].base += BigInt(1);
  return parts.map(({ memberId, base }) => ({ memberId, amount: moneyFromMinor(currency, base) }));
}
