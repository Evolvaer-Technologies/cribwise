import { commercialCatalog, type CommercialProduct } from "./commerce";
import { type MarketResult } from "./markets";
import { currentMarket, ukFormat } from "./uk-market";

// Product eligibility, terms and checkout price remain server-controlled.
export function regionalCommerce(jurisdiction: string) {
  const market = currentMarket(jurisdiction);
  if (!market || market.capabilities.commerce === "unavailable") return null;
  return { currency: ukFormat().currency, intervals: ["one_time", "month", "year"] as const };
}
export function regionalCatalogue(jurisdiction: string, input: unknown): MarketResult<CommercialProduct[]> {
  const config = regionalCommerce(jurisdiction);
  if (!config) return { status: "unavailable", reason: "unsupported_market" };
  const parsed = commercialCatalog.safeParse(input);
  if (!parsed.success) return { status: "unavailable", reason: "invalid_catalogue" };
  const value = parsed.data
    .map((product) => ({
      ...product,
      prices: product.prices.filter(
        (price) => price.currency === config.currency && config.intervals.includes(price.billingInterval),
      ),
    }))
    .filter((product) => product.prices.length);
  if (!value.length) return { status: "unavailable", reason: "missing_prices" };
  return value.reduce((n, p) => n + p.prices.length, 0) < parsed.data.reduce((n, p) => n + p.prices.length, 0)
    ? { status: "limited", value, reason: "excluded_prices" }
    : { status: "available", value };
}
