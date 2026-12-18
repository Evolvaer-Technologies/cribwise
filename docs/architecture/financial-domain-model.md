# KW-302 · Financial domain model

The [contracts workspace](../../packages/contracts/index.ts) exports TypeScript types and runtime Zod schemas. Use `MoneySchema.parse(input)` or `RentalPriceSchema.safeParse(input)` at boundaries. Strict schemas reject unrecognized fields. No calculation here is connected to live comparisons, stored records or a True Cost Engine.

## Contract reference

| Type | Meaning |
| --- | --- |
| Money | A three-letter uppercase currency code and a non-negative safe integer in minor units. GBP 12345 represents £123.45. |
| PricePeriod | week, month, year or contract. A contract price is the amount for its specified term. |
| PriceBasis | person, room, property or unknown. The payer and the physical accommodation type are separate choices. |
| RentalPrice | Amount, period, pricing basis, expense source and bills status. |
| TenancyDuration | Fixed start and exclusive end, or an open periodic tenancy with a start and renewal period. |
| RecurringExpense | Identified charge with a recurring rate, such as utilities. |
| OneOffExpense | Identified non-recoverable expense with a due date. |
| RefundableDeposit | Recoverable security payment with its own due date. |
| UpfrontPayment | A reference to a dated schedule payment due by move-in, including its amount and kind. |
| HouseholdContribution | Member UUID and the amount allocated to that member. |
| CostEstimate | Point estimate, pricing basis, period, source and optional range. A known point must fall within any known range. |
| CostRange | Inclusive lower and upper amounts in the same currency and in ascending order. Period and basis come from the enclosing estimate. |

Amounts reuse the [KW-301 field states](property-domain-model.md). Only known values carry money. Unknown, unavailable and not applicable remain distinct. An explicit zero describes a known charge of zero. Optional original JSON is source material and never used as a numeric operand. The source labels advertised, estimated, user_reported and confirmed identify how a value was obtained. A known estimate still has estimated provenance.

## Precision and normalisation

Persist JSON-safe integer minor units. Use `moneyFromDecimal` for unsigned decimal strings and supply the currency's authoritative minor digit count (for example 2 for GBP). Numeric currency codes, commas, exponent notation and signed values are outside this input format. Currency code shape is checked, but the caller is responsible for valid code and scale pairing. No exchange rates are applied. `moneyFromMinor` accepts an exact bigint. Both paths reject overflow beyond Number.MAX_SAFE_INTEGER.

The utility uses integer ratios with bigint intermediates and rounds half up once to the nearest minor unit. For weekly, monthly and annual comparisons use the original amount multiplied by the number of source periods in a standard year and divided by the number of destination periods. The counts are 52, 12 and 1 respectively. Always derive each view directly from the original rate to avoid compounded rounding.

```ts
import { convertPeriod, moneyFromDecimal } from "@evolvaer/contracts";

const rent = moneyFromDecimal("142.00", "GBP", 2);
convertPeriod(rent, "week", "month"); // 61533 pence
convertPeriod(rent, "week", "year");  // 738400 pence
convertPeriod(moneyFromDecimal("900", "GBP", 2), "month", "year"); // 1080000 pence
```

A fixed-contract amount has no standard annual conversion. `convertPeriod` rejects it at compile time and runtime. Calendar months never default to four weeks.

## Household scope

`householdRent(price, { people, rooms })` returns rent only for the original period. It uses the relevant positive integer count for a uniform per-person or per-room rate and keeps whole-property amounts unchanged. It returns null when no amount, applicable count or basis is known. Price different rooms separately if their rates differ.

`allocateContributions(total, shares)` takes unique member UUIDs and positive integer weights. Use equal weights for an even split. It floors each exact proportional share, then distributes leftover minor units by largest fractional remainder. Ascending UUID breaks ties independently of input order. A £100.01 payment with weights 2, 1, 1 yields £50.01, £25 and £25. No assumption is made about family, student status or the relationship between people and rooms.

## Contractual schedule

Pass `summarizeSchedule` a complete PaymentSchedule for one payer scope and currency. Resolve rates and shares into actual instalment amounts first. Each entry needs a unique UUID and its actual due date. Rent and bills carry inclusive start and exclusive end dates. They cover the term in contiguous intervals, independently for each kind. Provide one combined bills line per interval. Use the supplied contractual instalment for short months, leap days or partial periods. No automatic proration is inferred.

- Fixed terms use the actual exclusive end. Periodic terms require a separate horizonExclusive for the period being evaluated. The renewal cadence alone cannot determine liability.
- The payment date and the period covered can differ. Advance rent may be due before the start. A final bill can be due after the end. Move-in must fall within the evaluated term.
- The upfront list references entries due on or before move-in. Never insert an additional charge for the first month's rent. Duplicate IDs and overlapping rent coverage are rejected. Reserve the expense kind for genuine one-off costs.
- Total cost sums rent, additional bills and non-recoverable expenses once. Refundable deposits are reported separately. Cash required by move-in includes all scheduled upfront amounts, including refundable deposits. These totals overlap and must never be added together.
- A schedule is assumed exhaustive. An omitted deposit or fee means none is payable. Supply a dated unknown entry for a required payment whose amount is missing. If payment dates or the schedule itself are missing, defer the summary. A later unknown payment affects only totals that include it.
- Included and not-applicable bills reject separate charges. Excluded, partial and capped bills need a complete schedule of additional amounts. A cap records the allowance and period, never a charge. Supply actual overage, including explicit zero where established. Missing coverage, unknown, unavailable or unconfirmed inclusion leaves overall cost and move-in cash unknown when the liability timing cannot be established.
- A summary carries the set of payment sources. Treat totals with estimated entries as projections. The function cannot confirm contractual terms or detect a mislabelled fee.

The test fixture spans 1 February through 15 March 2028. Rent instalments are £900 and £420. A £70 moving charge and £950 refundable deposit are due by move-in with the first rent. Total cost is £1,390, move-in cash is £1,920 and refundable deposits are £950.

## Compatibility and verification

The existing public comparison, private comparison and ranking functions remain unchanged. For opt-in use, pass a public option through KW-301's `offerFromPublicOption`, then `priceFromRentalOffer(offer, source, minorDigits)`. The adapter preserves the supplied period, basis and bill state for known rent. Missing rent returns null. Retain the original offer for the detailed missing state. `legacyWeeklyRent` reads a private GBP weekly amount without assuming bills or duration. Legacy numbers are read through their decimal string representation. Precision already lost in legacy data cannot be restored.

Run `npm run typecheck`, `npm run test:unit`, `npm run test:integration` and `npm run test:e2e`. The [financial tests](../../apps/web/tests/unit/financial-domain.test.ts) use synthetic amounts and dates. The [existing regression fixtures](../testing/financial-fixtures.md) remain the reference for application rankings.
