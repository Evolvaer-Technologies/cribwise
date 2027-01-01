import { z } from "zod";
import { convertPeriod, moneyFromDecimal } from "./money";
import { housingSearchFilters } from "./housing-search";

export const intentStates = ["draft", "active", "paused", "fulfilled", "archived"] as const;
export type IntentState = typeof intentStates[number];
export const intentTransitions: Record<IntentState, readonly IntentState[]> = {
  draft: ["active", "archived"], active: ["paused", "fulfilled", "archived"],
  paused: ["active", "fulfilled", "archived"], fulfilled: ["archived"], archived: [],
};
export const intentGoals = ["Rent", "Relocate", "Student accommodation", "Shared accommodation", "Explore", "Household search"] as const;
export const commuteModes = {
  walk: "Walking", cycle: "Cycling", drive: "Driving", transit: "Public transport",
  mixed: "Walking and public transport", parkRide: "Driving and public transport",
};
export const requirementLabels = {
  property_type: "Property type", bedrooms: "Minimum bedrooms", bathrooms: "Minimum bathrooms",
  furnished: "Furnishing", parking: "Parking", garden: "Garden", step_free_access: "Step-free access",
  pets_allowed: "Pets allowed", bills_included: "Bills included", transport: "Public transport",
  neighbourhood: "Neighbourhood", proximity: "Near work or study", amenities: "Local amenities",
  accessibility: "Access needs",
};
const text = z.string().trim().max(100);
const date = z.union([z.literal(""), z.iso.date()]);
const time = z.union([z.literal(""), z.iso.time({ precision: -1 })]);
const minor = z.int().min(0).max(100_000_000).nullable();
export const intentBudget = z.strictObject({
  rentMinor: minor, maximumMonthlyExpenditureMinor: minor, utilitiesMinor: minor,
  transportMinor: minor, depositMinor: minor, upfrontAffordabilityMinor: minor,
  limit: z.enum(["Strict", "Flexible"]), currency: z.literal("GBP"),
});
export const intentLocation = z.strictObject({
  primary: text, alternatives: z.array(text.min(1)).max(4), radiusMiles: z.int().positive().max(500).nullable(),
  destination: text, mode: z.enum(["", ...Object.keys(commuteModes)]),
  commuteMinutes: z.int().positive().max(1440).nullable(), arrivalBy: time, departureAfter: time,
  overnight: z.boolean(),
});
export const intentPriority = z.enum(["Required", "Preferred", "Flexible"]);
export const intentRequirements = z.partialRecord(z.enum(Object.keys(requirementLabels) as [keyof typeof requirementLabels]),
  z.strictObject({ value: text.min(1), priority: intentPriority })).refine(rows =>
    [rows.bedrooms, rows.bathrooms].every(row => !row || /^([1-9]|1[0-2])$/.test(row.value)));
export const housingIntent = z.strictObject({
  id: z.uuid(), profileId: text.nullable(), groupId: text.min(1).nullable(), name: text,
  state: z.enum(intentStates), step: z.int().min(0).max(5), goal: z.enum(intentGoals),
  urgency: z.enum(["Exploring", "Soon", "Urgent"]), moveIn: date, location: intentLocation,
  budget: intentBudget, requirements: intentRequirements, reviewDate: date,
  notifications: z.enum(["Off", "Daily", "Weekly"]),
  version: z.int().positive().optional(),
});
export type HousingIntent = z.infer<typeof housingIntent>;
export interface HousingIntentService {
  list(): Promise<HousingIntent[]>;
  save(intent: HousingIntent): Promise<HousingIntent[]>;
}
export function intentMinor(value: string) {
  if (!value.trim()) return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) throw Error("Use pounds and up to two decimal places.");
  return minor.parse(moneyFromDecimal(value, "GBP", 2).minorUnits);
}
export function intentFilters(intent: HousingIntent) {
  const rent = intent.budget.rentMinor;
  return housingSearchFilters.parse({
    location: intent.location.primary || null,
    minBedrooms: intent.requirements.bedrooms ? Number(intent.requirements.bedrooms.value) : null,
    maxWeeklyRentMinor: rent === null ? null : convertPeriod({ currency: "GBP", minorUnits: rent }, "month", "week").minorUnits,
  });
}
