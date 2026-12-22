import "server-only";
import { z } from "zod";
import { apiEvidence, approvedFacts, decisionPreferences,
  type ProductName } from "@evolvaer/contracts";
import { licensedRent } from "./licensing";

import { scenarios } from "../../cost-scenarios";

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
