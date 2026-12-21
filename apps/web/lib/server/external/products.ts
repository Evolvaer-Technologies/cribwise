import "server-only";
import { z } from "zod";
import { apiEvidence, approvedFacts, costAssumptions, decisionPreferences, evaluateCostScenarios,
  type ProductName } from "@evolvaer/contracts";
import { licensedRent } from "./licensing";

function scenarios(weeklyMinor: number, raw: unknown) {
  const input = costAssumptions.parse(raw);
  const money = (minorUnits: number) => ({ currency: "GBP", minorUnits });
  const id = "10000000-0000-4000-8000-000000000001";
  // Treat one advertised unit and the caller's additional spending as one cost basket.
  const totals = evaluateCostScenarios({
    currency: "GBP", inventoryComplete: true,
    rent: { amount: { status: "known", value: money(weeklyMinor) }, basis: "property",
      source: "advertised", period: "week", bills: { status: "included" } },
    expenses: [{ category: "other", expense: { id, source: "estimated", basis: "property",
      period: "month", label: "Additional spending", amount: { status: "known", value: money(input.monthlyExtrasMinor) } } }],
  }, [{ id, kind: "range", assumption: "Customer-supplied monthly extras",
    range: { low: money(input.lowMinor), high: money(input.highMinor) } }]);
  return { lowMinor: totals.low.estimatedTotal?.monthly.minorUnits,
    monthlyMinor: totals.central.estimatedTotal?.monthly.minorUnits,
    highMinor: totals.high.estimatedTotal?.monthly.minorUnits,
    limitations: ["One advertised unit plus supplied net monthly extras only. Bounds are scenarios, not probabilities."] };
}

export function productData(name: ProductName, raw: unknown, input: unknown) {
  const { facts, additional, ...base } = z.looseObject({ facts: z.unknown().optional(),
    additional: z.unknown().optional() }).parse(raw);
  const { reference, area, basis, currency, weeklyMinor, monthlyMinor, evidence } = licensedRent(base);
  const identity = { reference, area, evidence };
  if (name === "true-cost") return { ...identity, currency, basis, ...scenarios(weeklyMinor, input) };
  const source = apiEvidence.parse(additional);
  if (Date.parse(source.observedAt) > Date.now() || Date.parse(source.validUntil) <= Date.now())
    throw Error("Invalid evidence");
  evidence.push(source);
  if (name === "locations") return { ...identity, ...approvedFacts.locations.parse(facts),
    limitations: ["Walking estimates to station and local amenities. Null means unknown. No timetable guarantee."] };
  if (name === "community") return { ...identity, ...approvedFacts.community.parse(facts),
    limitations: ["Rounded share reporting quiet surroundings in a reviewed cohort. No population inference."] };
  const property = approvedFacts.properties.parse(facts);
  if (name === "properties") return { ...identity, ...property };
  const preferences = decisionPreferences.parse(input);
  const unmet = [];
  if (monthlyMinor > preferences.maxMonthlyRentMinor) unmet.push("budget");
  if (property.bedrooms < preferences.minimumBedrooms) unmet.push("bedrooms");
  if (preferences.garden === "required" && !property.garden) unmet.push("garden");
  return { ...identity, basis, currency, eligible: !unmet.length, unmet, monthlyRentMinor: monthlyMinor,
    preferredGardenMet: preferences.garden === "preferred" ? property.garden : null,
    limitations: ["Only advertised rent, bedroom count and garden are evaluated. Availability and total spending are unknown."] };
}
