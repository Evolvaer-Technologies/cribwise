import { encodeService, type PassportFact } from "@evolvaer/contracts";
export const context = {
  source: "Synthetic services",
  reference: "Demo 1",
  precision: "dwelling" as const,
  observedAt: "2025-01-01T00:00:00Z",
  expiresAt: "2030-01-01T00:00:00Z",
};
export function fact(attribute: PassportFact["attribute"], data: unknown): PassportFact {
  return {
    id: "00000000-0000-4000-8000-000000000505",
    attribute,
    revision: 1,
    source: "official",
    value: encodeService(data),
    verification: "unverified",
    status: "known",
    freshness: "current",
    observedAt: context.observedAt,
    retrievedAt: context.observedAt,
    expiresAt: context.expiresAt,
    effectiveFrom: null,
    confidence: null,
    dimension: null,
  };
}
