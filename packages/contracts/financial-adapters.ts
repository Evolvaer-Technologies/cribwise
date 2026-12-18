import { RentalOfferSchema, type RentalOffer } from "./rental-offer";
import { RentalPriceSchema, type ExpenseSource, type RentalPrice } from "./financial";
import { moneyFromDecimal } from "./money";

// Legacy major-unit numbers cross into minor units only here. No write back to comparisons.
export function priceFromRentalOffer(
  input: RentalOffer,
  source: ExpenseSource,
  minorDigits: number,
): RentalPrice | null {
  const { rent, bills } = RentalOfferSchema.parse(input);
  if (rent.status !== "known") return null;
  const { amount, currency, basis, period } = rent.value;
  return RentalPriceSchema.parse({
    amount: { status: "known", value: moneyFromDecimal(String(amount), currency, minorDigits) },
    basis,
    period,
    source,
    bills: { status: bills.status === "known" ? bills.value : bills.status },
  });
}

// The private comparison model has only a weekly GBP amount. Missing is never free.
export function legacyWeeklyRent(amount: number | null | undefined) {
  return amount == null ? null : moneyFromDecimal(String(amount), "GBP", 2);
}
