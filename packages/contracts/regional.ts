import { MoneySchema, type Money } from "./financial";
import { MeasurementSchema } from "./evidence";
import { PropertyAddressSchema } from "./property";
import { regionalFormat, type MarketResult, type RegionalFormat, type RentPeriod } from "./markets";
import { convertRentRate, moneyFromDecimal } from "./money";
import { capability, ukFormat } from "./uk-market";

const unavailable = (reason: string) => ({ status: "unavailable" as const, reason });

const currencyFormat = regionalFormat.pick({ locale: true, currency: true, digits: true });

// Formatting accepts a preview profile independently of the operational market gate.
export function formatAmount(
  input: Money,
  profile: Pick<RegionalFormat, "currency" | "digits" | "locale">,
): string {
  const { locale, currency, digits } = currencyFormat.parse({ locale: profile.locale, currency: profile.currency, digits: profile.digits });
  const amount = MoneySchema.parse(input);
  if (amount.currency !== currency) throw RangeError("Currency mismatch");
  const scale = BigInt(10) ** BigInt(digits);
  const minor = BigInt(amount.minorUnits);
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  // Formatting the integer and fraction separately avoids losing cents near MAX_SAFE_INTEGER.
  const fraction = new Intl.NumberFormat(locale, { useGrouping: false, minimumIntegerDigits: digits || 1 });
  return formatter
    .formatToParts(minor / scale)
    .map((part) => (part.type === "fraction" ? fraction.format(Number(minor % scale)) : part.value))
    .join("");
}

export function rentalQuote(
  jurisdiction: string,
  decimal: string,
  from: RentPeriod,
  to: RentPeriod,
): MarketResult<Money> {
  if (capability(jurisdiction, "rent") !== "available") return unavailable("unsupported_market");
  const { currency, digits, periods } = ukFormat();
  try {
    const price = convertRentRate(moneyFromDecimal(decimal, currency, digits), from, to, periods);
    return price ? { status: "available", value: price } : unavailable("unsupported_period");
  } catch {
    return unavailable("invalid_amount");
  }
}

export function formatAddress(input: unknown, profile: RegionalFormat): MarketResult<string[]> {
  const address = PropertyAddressSchema.safeParse(input);
  if (!address.success) return unavailable("invalid_address");
  const { lines, required } = regionalFormat.parse(profile).address;
  const value = lines
    .map((line) =>
      line
        .map((key) => address.data[key]?.trim())
        .filter(Boolean)
        .join(" "),
    )
    .filter(Boolean);
  if (!value.length) return unavailable("missing_address");
  return required.some((key) => !address.data[key]?.trim())
    ? { status: "limited", reason: "incomplete_address", value }
    : { status: "available", value };
}

const metres = { m: 1, km: 1000, ft: 0.3048, m2: 1, ft2: 0.3048 ** 2 };
type Unit = keyof typeof metres;
export function regionalMeasurement(
  input: unknown,
  profile: RegionalFormat,
): MarketResult<{ amount: number; unit: Unit }> {
  const measurement = MeasurementSchema.safeParse(input);
  if (!measurement.success) return unavailable("invalid_measurement");
  const { unit, amount } = measurement.data;
  if (!(unit in metres)) return unavailable("unsupported_dimension");
  const format = regionalFormat.parse(profile);
  const target = unit === "ft2" || unit === "m2" ? format.area : format.distance;
  const converted = amount * (metres[unit as Unit] / metres[target]);
  return Number.isFinite(converted)
    ? { status: "available", value: { unit: target, amount: converted } }
    : unavailable("out_of_range");
}

// Use the runtime currency metadata only for displaying an existing monetary fact.
// An unknown currency must never silently fall back to two digits.
export function displayMoney(input: Money, locale: string): string {
  const amount = MoneySchema.safeParse(input);
  if (!amount.success) return "Unavailable";
  const { currency } = amount.data;
  try {
    if (typeof Intl.supportedValuesOf !== "function" && currency !== "GBP") return "Unavailable";
    if (
      typeof Intl.supportedValuesOf === "function" &&
      !Intl.supportedValuesOf("currency").includes(currency)
    )
      return "Unavailable";
    const digits = new Intl.NumberFormat(locale, { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits;
    if (digits === undefined) return "Unavailable";
    return formatAmount(amount.data, { locale, currency, digits });
  } catch {
    return "Unavailable";
  }
}
