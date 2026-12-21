import { z } from "zod";
import { EntityIdSchema, type PassportFact } from "@evolvaer/contracts";

const topics = {
  epc: [/\bepc\b|energy rating/i, ["epc", "floor_area", "heating", "insulation"], "epc"],
  kwh: [/kwh|kilowatt/i, ["utility_expenses"], "kwh"],
  "standing-charges": [/standing charge/i, ["utility_expenses"], "standing-charges"],
  energy: [
    /energy|heating|electricity|gas bill/i,
    ["epc", "heating", "insulation", "utility_expenses"],
    "energy-tariffs",
  ],
  "council-tax": [/council tax/i, ["council_tax"], "council-tax"],
  deposit: [/deposit/i, [], "deposits"],
  contract: [/tenanc|contract/i, ["occupancy"], "tenancies"],
  water: [/water/i, ["water"], "water-meters"],
  broadband: [/broadband|internet|wi-?fi/i, ["broadband"], "broadband"],
  hmo: [/\bhmo\b|shared house/i, ["occupancy", "physical_type"], "hmo"],
  bills: [/bills|utilities/i, ["utility_expenses", "water", "recurring_expenses"], "bills-included"],
  journey: [/\bcommut(?:e|es|ing)\b|journey/i, [], null],
  community: [
    /neighbour|community|resident/i,
    ["community", "neighbourhood", "maintenance", "property_condition"],
    null,
  ],
  affordability: [
    /afford|budget|total cost/i,
    ["rental_price", "utility_expenses", "council_tax", "recurring_expenses"],
    "affordability",
  ],
  weekly: [/\brent(?:al|s)?\b|cheapest|weekly|monthly/i, ["rental_price"], null],
  checks: [
    /viewing|bedroom|bathroom|condition|maintenance/i,
    [
      "bedrooms",
      "bathrooms",
      "floor_area",
      "property_condition",
      "maintenance",
      "physical_type",
      "occupancy",
    ],
    null,
  ],
} as const satisfies Record<
  string,
  readonly [RegExp, readonly PassportFact["attribute"][], string | null]
>;
export type Topic = keyof typeof topics;
const aliases = {
  "energy-tariffs": "energy",
  deposits: "deposit",
  tenancies: "contract",
  "water-meters": "water",
  "bills-included": "bills",
} as const;
const keys = Object.keys(topics) as Topic[];
export const contextInput = z
  .strictObject({
    propertyId: EntityIdSchema.optional(),
    comparisonId: EntityIdSchema.optional(),
    groupId: EntityIdSchema.optional(),
    locationComparisonId: EntityIdSchema.optional(),
    housingProfileId: EntityIdSchema.optional(),
    housingProfileVersion: z.number().int().positive().optional(),
    includeHousingPreferences: z.literal(true).optional(),
    question: z.string().trim().min(1).max(500).optional(),
    topic: z
      .union([
        z.enum(keys),
        z.enum(Object.keys(aliases) as (keyof typeof aliases)[]).transform((k) => aliases[k]),
      ])
      .optional(),
    preferences: z
      .strictObject({ consent: z.literal(true), period: z.enum(["week", "month", "year"]) })
      .optional(),
  })
  .refine((x) => !!(
    x.propertyId || x.comparisonId || x.locationComparisonId || x.topic || x.question
  ))
  .refine((x) => !x.groupId || !!x.comparisonId)
  .refine((x) => !x.groupId || !x.propertyId)
  .refine((x) => !x.housingProfileId ||
    (x.includeHousingPreferences === true && x.housingProfileVersion !== undefined))
  .refine((x) => !x.housingProfileVersion || !!x.housingProfileId)
  .refine((x) => !x.includeHousingPreferences || !!x.housingProfileId);
export type ContextInput = z.input<typeof contextInput>;
export function selection(input: z.output<typeof contextInput>) {
  const topic =
    input.topic ??
    keys.find((t) => topics[t][0].test(input.question ?? "")) ??
    (input.question ? null : input.comparisonId ? "weekly" : "checks");
  const fields: readonly string[] = topic ? topics[topic][1] : [];
  const pricing = topic === "weekly" || topic === "affordability";
  return {
    topic,
    fields,
    knowledge: topic ? topics[topic][2] : null,
    pricing,
    offers: pricing || topic === "bills" || topic === "contract",
    comparison:
      pricing || topic === "bills" || topic === "deposit" || topic === "contract" || topic === "journey",
  };
}
