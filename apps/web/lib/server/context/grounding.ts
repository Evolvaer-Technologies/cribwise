import "server-only";
import { z } from "zod";
import { formatExplanationPounds as display, knowledgeContent } from "@evolvaer/contracts";
import type { IntelligenceContext } from ".";

const text = z.string().min(1);
const statement = z.strictObject({
  text,
  evidenceIds: z.array(text),
  calculationVersion: text.optional(),
});
export const explanation = z.strictObject({
  title: text,
  summary: text,
  supportingFacts: z.array(statement),
  personalImplications: z.array(text).min(1),
  uncertainties: z.array(text),
  recommendedQuestions: z.array(text).min(1),
  evidenceIds: z.array(text),
  knowledgeReferences: z.array(knowledgeContent.pick({ id: true, version: true, sources: true })),
  mode: z.enum(["deterministic", "assisted"]),
});

const warnings: Record<string, string> = {
  conflicting_claims: "Some records disagree or are disputed. No disputed value has been chosen.",
  unverified_claims: "Some claims have not been independently verified.",
  free_text_withheld: "Some source text was withheld and cannot support an answer.",
  unknown_freshness: "Some records have no confirmed update date.",
  partial_context: "Only part of the available information was reviewed.",
  unverified_offers: "Advertised terms need confirmation.",
  unverified_comparison: "Saved comparison details have not been verified.",
  constant_weekly_rent_assumed: "Contract rent assumes the weekly rate stays the same.",
  rent_only_not_total_cost: "Rent excludes any extra costs. It does not establish affordability.",
};
const missing: Record<string, string> = {
  jurisdiction: "The applicable UK nation has not been established.",
  reviewed_knowledge: "No current reviewed guidance is available for this topic here.",
  unsupported_topic: "This question is outside the available housing topics.",
  personal_affordability_not_assessed: "Your income and personal budget have not been assessed.",
  normalised_rent: "An advertised rent could not be converted to the selected period.",
};
const readable = (value: string) => value.replaceAll("_", " ");
const titles = {
  epc: "Energy Performance Certificate (EPC)",
  energy: "Energy use",
  kwh: "Kilowatt hours",
  "standing-charges": "Standing charges",
  "council-tax": "Council Tax",
  deposit: "Deposits",
  contract: "Rent over the contract",
  bills: "Bills included in rent",
  weekly: "Rent comparison",
  affordability: "Housing costs and your budget",
  community: "Local reports",
  journey: "Journey times",
  checks: "Viewing checks",
  broadband: "Broadband",
  water: "Water supply",
  hmo: "Houses in multiple occupation",
};

const periods = {
  week: "per week",
  month: "per month",
  year: "per year",
  contract: "over the contract",
};

const optionId = (o: IntelligenceContext["options"][number]) => "option:" + o.option + "@" + o.updatedAt;

// Check every rendered rent against its own source, including the period and
// calculation version. The model cannot supply text, rates or evidence IDs.
function checkRent(c: IntelligenceContext, fact: z.infer<typeof statement>) {
  const [id] = fact.evidenceIds;
  const result =
    c.options.find((o) => optionId(o) === id)?.calculated ??
    c.offers.find((o) => o.id === id)?.calculated;
  if (
    !result ||
    result.version !== fact.calculationVersion ||
    !fact.text.includes(display(result.amount) + " " + periods[result.period])
  )
    throw Error("Unmatched calculation");
}

export function ground(c: IntelligenceContext, propertyId?: string) {
  const facts: z.infer<typeof statement>[] = [];
  const descriptors: string[] = [];
  const warningsSet = new Set(c.uncertainty.map((key) => warnings[key] ?? readable(key)));
  for (const key of c.missing) {
    if (key === "jurisdiction" && !c.missing.includes("reviewed_knowledge")) continue;
    warningsSet.add(
      missing[key] ??
        "Missing information about " +
          readable(key.replace(/_calculated$/, "_rent").replace(/^omitted_/, "")) +
          ".",
    );
  }
  function add(kind: string, sentence: string, evidenceIds: string[] = [], calculationVersion?: string) {
    descriptors.push(kind);
    facts.push({ text: sentence, evidenceIds, ...(calculationVersion ? { calculationVersion } : {}) });
  }
  for (const group of c.facts) {
    const field = readable(group.attribute);
    const ids = group.records.map((f) => f.id + "@" + f.revision);
    if (group.conflict) {
      add("conflict " + field, "The records for " + field + " disagree or are disputed.", ids);
      continue;
    }
    for (const record of group.records) {
      const v = record.value;
      if (v === null) continue;
      // No prices or unitless expense figures from raw observations.
      if (["rental_price", "utility_expenses", "recurring_expenses"].includes(group.attribute)) {
        warningsSet.add("Raw cost reports cannot establish a comparable price.");
        continue;
      }
      const value =
        typeof v === "object" && "unit" in v
          ? v.amount + " " + v.unit
          : typeof v === "string"
            ? v
            : typeof v === "number" &&
                ["bedrooms", "bathrooms"].includes(field) &&
                Number.isSafeInteger(v) &&
                v >= 0
              ? String(v)
              : null;
      if (!value) {
        warningsSet.add("The recorded value for " + field + " needs confirmation.");
        continue;
      }
      add(
        field + " report",
        "A " + readable(record.source) + " record reports " + field + " as " + value + ".",
        [record.id + "@" + record.revision],
      );
    }
  }
  for (const [field, value] of Object.entries(c.attributes)) {
    if (propertyId && value && value !== "unknown") {
      warningsSet.add("Property type and occupancy records are unverified and may be out of date.");
      add(
        "property type",
        "The property record lists " +
          (field === "physicalType" ? "type" : "occupancy") +
          " as " +
          readable(value) +
          ".",
        [propertyId],
      );
    }
  }

  type Rate = NonNullable<IntelligenceContext["options"][number]["calculated"]>;
  function rent(label: string, id: string, rate: Rate, basis: string) {
    if (rate.amount.currency !== "GBP") {
      warningsSet.add("Only sterling prices are shown.");
      return;
    }
    const unit = basis === "unknown" ? "price basis unknown" : "per " + basis;
    add(
      "calculated rent " + rate.period,
      label + " rent is " + display(rate.amount) + " " + periods[rate.period] + " (" + unit + ").",
      [id],
      rate.version,
    );
  }
  function bills(label: string, id: string, value?: string) {
    if (!value || value === "unknown") return;
    add("bills " + value, label + " lists bills as " + readable(value) + ".", [id]);
  }
  for (const [index, o] of c.offers.entries()) {
    const label = "Property offer " + (index + 1);
    if (o.calculated) rent(label, o.id, o.calculated, o.basis);
    bills(label, o.id, o.bills);
  }
  for (const o of c.options) {
    const label = "Saved option " + o.option;
    const id = optionId(o);
    if (o.calculated) rent(label, id, o.calculated, o.basis ?? "unknown");
    if (o.deposit) add("deposit", label + " lists a deposit of " + display(o.deposit) + ".", [id]);
    if (o.commuteMinutes != null)
      add("journey time", label + " lists a journey of " + o.commuteMinutes + " minutes.", [id]);
    bills(label, id, o.bills);
  }
  if (c.options.length && c.offers.length)
    warningsSet.add("The property offers have not been matched to your saved options.");
  // Compare existing rent outputs only. Unknown price bases rule out ranking total costs.
  for (const lower of c.options) {
    const rate = lower.calculated;
    if (!rate || lower.bills !== "excluded") continue;
    const included = c.options.find(
      (o) =>
        o.bills === "included" &&
        o.calculated?.period === rate.period &&
        o.calculated.amount.currency === rate.amount.currency &&
        o.calculated.amount.minorUnits > rate.amount.minorUnits,
    );
    if (!included) continue;
    add(
      "lower listed rent excludes bills",
      `Saved option ${lower.option} lists a lower rent but excludes bills. Option ${included.option} includes bills. Check that the prices cover the same people.`,
      [optionId(lower), optionId(included)],
    );
    break;
  }
  for (const fact of facts) if (fact.calculationVersion) checkRent(c, fact);
  for (const entry of c.knowledge) add("reviewed definition", entry.definition);

  const advice: [string, string][] = [];
  if (c.uncertainty.includes("conflicting_claims"))
    advice.push([
      "Conflicting reports can refer to different dates or units. Check before relying on them.",
      "Which dated record applies to this exact home?",
    ]);
  if (c.options.some((o) => o.calculated) || c.offers.some((o) => o.calculated))
    advice.push([
      "A lower rent can still cost you more if you pay bills separately.",
      "Does each price cover the same number of people and services?",
    ]);
  if (c.topic === "contract")
    advice.push([
      "A shorter contract may leave part of your stay uncovered.",
      "Which dates does the rent cover?",
    ]);
  if (c.topic === "deposit")
    advice.push([
      "A deposit affects the cash you need to move in.",
      "When is the deposit due and how is it returned?",
    ]);
  if (c.topic === "journey")
    advice.push([
      "Travel time alone cannot tell you the cost of your commute.",
      "What would my usual return trip cost?",
    ]);
  if (c.topic === "bills" || c.topic === "energy" || c.topic === "epc")
    advice.push([
      "Your usage can change what you pay.",
      "Which bills have usage limits or extra charges?",
    ]);
  if (c.topic === "council-tax" || c.topic === "hmo")
    advice.push([
      "General guidance cannot establish your eligibility.",
      "Which rules apply to my household and this address?",
    ]);
  advice.push([
    "Check the details that matter to you before committing.",
    "Can you confirm the current details in writing?",
  ]);
  return {
    title: c.topic ? titles[c.topic] : "Housing information",
    facts,
    descriptors,
    advice,
    uncertainties: [...warningsSet],
    evidenceIds: [...new Set(facts.flatMap((f) => f.evidenceIds))],
    knowledgeReferences: c.knowledge.map(({ id, version, sources }) => ({ id, version, sources })),
  };
}
