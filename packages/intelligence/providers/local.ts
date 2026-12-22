import { capability, currentMarket, type MarketResult } from "@evolvaer/contracts";
import { identitySchema, type Identity, type EnrichmentRequest } from "../contracts";

// Adapt an already authorised identity. Do not infer a jurisdiction from a postcode or language.
export function localIdentity(input: unknown): MarketResult<Identity> {
  const identity = identitySchema.safeParse(input);
  if (!identity.success || identity.data.precision === "unknown")
    return { status: "unavailable", reason: "missing_identity" };
  const market = currentMarket(identity.data.country);
  if (!market || market.capabilities.identity === "unavailable")
    return { status: "unavailable", reason: "unsupported_market" };
  return { status: "limited", reason: "requires_provider_match", value: identity.data };
}

export function supportsAttribute(country: string, attribute: EnrichmentRequest["attribute"]) {
  if (attribute === "epc") return capability(country, "energy") !== "unavailable";
  if (attribute === "council_tax") return capability(country, "charges") !== "unavailable";
  return capability(country, "identity") !== "unavailable";
}
