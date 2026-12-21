import "server-only";
import { z } from "zod";
import { apiEvidence, normaliseCosts } from "@evolvaer/contracts";

const observation = z.strictObject({
  reference: z.uuid(), area: z.string().min(1).max(100), weeklyMinor: z.int().positive(),
  basis: z.enum(["room", "person", "property"]), evidence: apiEvidence,
});

// The same rights apply to every derived value. Reject incomplete lineage.
export function licensedRent(input: unknown, now = Date.now()) {
  const { reference, area, basis, weeklyMinor, evidence } = observation.parse(input);
  if (Date.parse(evidence.observedAt) > now || Date.parse(evidence.validUntil) <= now)
    throw Error("Observation unavailable");
  const currency = "GBP";
  const costs = normaliseCosts(currency, [{ amount: { minorUnits: weeklyMinor, currency }, period: "week" }]);
  return { reference, area, basis, currency, weeklyMinor, monthlyMinor: costs.monthly.minorUnits,
    annualMinor: costs.annual.minorUnits, evidence: [evidence] };
}
