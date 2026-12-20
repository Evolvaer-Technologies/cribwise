import { z } from "zod";
import type { Provider } from "../contracts";

const raw = z.strictObject({
  reference: z.string(),
  unit: z.string().nullable(),
  level: z.enum(["building", "dwelling", "room"]),
  rating: z.string().regex(/^\s*[a-g]\s*$/i),
  observedAt: z.string(),
});
export function mockEnergy(id = "synthetic-epc", rating = "c"): Provider {
  return {
    definition: {
      id,
      source: { type: "official", origin: "official_source" },
      version: "v1",
      jurisdictions: ["GB"],
      namespace: "fixture-registry",
      attributes: ["epc"],
      precision: "building",
      authentication: "none",
      limits: { perMinute: 30, concurrent: 2, timeoutMs: 500, attempts: 2, maxBytes: 4096 },
      licence: {
        review: "synthetic",
        terms: "Authored synthetic fixture only",
        commercial: true,
        storage: true,
        redistribution: true,
        derived: true,
        cache: true,
        requiresDisplayCredit: false,
        attribution: "Kribwise synthetic fixture",
        retention: "unlimited",
      },
      refreshSeconds: 3600,
      cost: { currency: "GBP", minorUnits: 0 },
      validation: "One A–G grade with an exact fixture identity",
      normalisation: "Trim and uppercase grade",
    },
    async fetch({ reference, level, unit }) {
      return Response.json({ reference, level, unit, rating, observedAt: "2025-01-01T00:00:00Z" });
    },
    validate(input) {
      return raw.parse(input);
    },
    normalise(value) {
      const { rating, ...fields } = raw.parse(value);
      return {
        ...fields,
        attribute: "epc",
        original: rating,
        normalised: { status: "known", value: rating.trim().toUpperCase() },
      };
    },
  };
}
