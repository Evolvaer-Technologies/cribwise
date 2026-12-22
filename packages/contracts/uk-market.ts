import { marketContract, type MarketCapability, type RegionalFormat } from "./markets";

// Existing coverage only. Neither request data nor a translated catalogue can activate a market.
const codes = new Map([
  ["GB", "GB"],
  ["UK", "GB"],
  ["United Kingdom", "GB"],
  ["England", "GB-ENG"],
  ["Wales", "GB-WLS"],
  ["Scotland", "GB-SCT"],
  ["Northern Ireland", "GB-NIR"],
  ...["GB-ENG", "GB-WLS", "GB-SCT", "GB-NIR"].map((code) => [code, code] as const),
]);
export const ukPeriods = Object.freeze({ week: 52, month: 12, year: 1 });
export function ukFormat(): RegionalFormat {
  return {
    locale: "en-GB",
    currency: "GBP",
    digits: 2,
    area: "m2",
    distance: "km",
    periods: { ...ukPeriods },
    address: {
      lines: [
        ["unitIdentifier"],
        ["buildingName"],
        ["buildingNumber", "street"],
        ["locality"],
        ["region"],
        ["postcode"],
        ["country"],
      ],
      required: ["street", "locality", "postcode"],
    },
  };
}
export const englandWalesProviders = ["GB-ENG", "GB-WLS", "England", "Wales"] as const;
export function ukEvidenceArea(code: string) {
  switch (codes.get(code)) {
    case "GB-ENG":
      return "England";
    case "GB-WLS":
      return "Wales";
    default:
      return null;
  }
}
export function currentMarket(input: string) {
  const jurisdiction = codes.get(input);
  if (!jurisdiction) return null;
  const records = ukEvidenceArea(input) ? "limited" : "unavailable";
  return marketContract.parse({
    version: 1,
    jurisdiction,
    assessment: "existing",
    capabilities: {
      rent: "available",
      identity: "limited",
      energy: records,
      charges: records,
      tenancy: "limited",
      transport: "limited",
      commerce: "limited",
    },
  });
}
export function capability(input: string, name: MarketCapability) {
  const market = currentMarket(input);
  return market ? market.capabilities[name] : "unavailable";
}
