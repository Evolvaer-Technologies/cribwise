import { z } from "zod";
import { EvidenceReferenceSchema } from "./evidence";
import { MoneySchema } from "./financial";
import { taxArea } from "./council-tax";
import { domesticCertificate } from "./epc";

const labels = {
  epc: "energy efficiency rating",
  councilTax: "Council Tax band",
  utilities: "utility estimate",
  bills: "list of bills included in rent",
  weekly: "weekly price",
  monthly: "monthly price",
  deposit: "deposit",
  contract: "contract cost",
  difference: "cost difference",
  commute: "commuting cost",
};
const topic = z.enum(Object.keys(labels) as (keyof typeof labels)[]);

// Local comparison fields have no persisted evidence revision.
const source = z.union([
  EvidenceReferenceSchema,
  z.strictObject({
    origin: z.enum(["demo", "published_listing"]),
    home: z.string().trim().min(1).max(300),
    field: z.enum(["rent", "bills", "weeks", "deposit"]),
  }),
]);
const evidence = z.array(source).min(1);
const amount = MoneySchema.refine(value => value.currency === "GBP");
const calculation = z.string().trim().min(1).max(120);
const period = z.enum(["week", "month", "year", "contract"]);
const calculated = { amount, calculation, evidence };

export const explanationFact = z.discriminatedUnion("topic", [
  z.strictObject({ topic: z.literal("epc"), grade: domesticCertificate.shape.grade.unwrap(), evidence }),
  z.strictObject({ topic: z.literal("councilTax"), ...taxArea.pick({ jurisdiction: true, band: true }).shape, evidence })
    .refine(f => f.jurisdiction === "Wales" || f.band !== "I"),
  z.strictObject({ topic: z.literal("bills"), included: z.enum(["included", "excluded", "partial"]), evidence }),
  z.strictObject({ topic: z.literal("deposit"), amount, evidence }),
  z.strictObject({ topic: z.enum(["weekly", "monthly", "contract"]), ...calculated }),
  z.strictObject({ topic: z.enum(["utilities", "commute", "difference"]), ...calculated, period }),
  z.strictObject({ topic: z.literal("missing"), field: topic }),
  z.strictObject({ topic: z.literal("conflict"), field: topic, evidence: evidence.min(2) })
    .refine(f => new Set(f.evidence.map(e => JSON.stringify(e))).size >= 2),
]);
export type ExplanationFact = z.infer<typeof explanationFact>;
const modeSchema = z.enum(["simple", "detailed"]);
export type ExplanationMode = z.infer<typeof modeSchema>;

// Display the exact pence supplied by the calculator, even above float precision.
export function formatExplanationPounds(value: z.infer<typeof amount>) {
  amount.parse(value);
  const digits = String(value.minorUnits).padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return "£" + whole + "." + digits.slice(-2);
}
const intervals = { week: "per week", month: "per month", year: "per year", contract: "over the contract" };

function renderV1(f: ExplanationFact): [string, string] {
  switch (f.topic) {
    case "epc":
      return [`The Energy Performance Certificate (EPC) gives this home a rating of ${f.grade}.`,
        "A is the most energy efficient and G is the least. Your bills also depend on how much energy you use."];
    case "councilTax":
      return [`This home is in Council Tax band ${f.band}.`,
        "Check the local council’s charges for this band and year. Your household may qualify for a discount."];
    case "bills":
      return [{
        included: "The rent includes bills.",
        excluded: "Bills are separate from the rent.",
        partial: "The rent includes some bills.",
      }[f.included], "Check which services you pay for and whether there is a limit on usage."];
    case "deposit":
      return [`The deposit is ${formatExplanationPounds(f.amount)}.`, "Check when you need to pay it and how to get it back."];
    case "weekly":
      return [`The weekly price is ${formatExplanationPounds(f.amount)}.`, "Check which bills the price covers."];
    case "monthly":
      return [`The monthly price is ${formatExplanationPounds(f.amount)}.`, "A calendar month is usually longer than four weeks."];
    case "contract":
      return [`The cost over the contract is ${formatExplanationPounds(f.amount)}.`, "Check the start and end dates when comparing contracts of different lengths."];
    case "utilities":
      return [`The estimate for utilities is ${formatExplanationPounds(f.amount)} ${intervals[f.period]}.`,
        "Your actual cost depends on usage and the rates you pay."];
    case "commute":
      return [`The commuting cost is ${formatExplanationPounds(f.amount)} ${intervals[f.period]}.`,
        "Check the route, fares and number of journeys used."];
    case "difference":
      return [`The cost difference is ${formatExplanationPounds(f.amount)} ${intervals[f.period]}.`,
        "Check that both prices cover the same services and number of people."];
    case "missing":
      return [`We don’t have enough information about the ${labels[f.field]}.`,
        "Check the source or ask the agent before relying on this comparison."];
    case "conflict":
      return [`The sources disagree about the ${labels[f.field]}.`,
        "Check the dates and confirm which source applies to this home. We have not chosen a value."];
  }
}

export function explainFact(input: ExplanationFact, mode: ExplanationMode = "simple") {
  const fact = explanationFact.parse(input);
  const [summary, detail] = renderV1(fact);
  return {
    template: fact.topic,
    version: 1 as const,
    mode: modeSchema.parse(mode),
    text: mode === "simple" ? summary : summary + " " + detail,
    evidence: "evidence" in fact ? fact.evidence : [],
    calculation: "calculation" in fact ? fact.calculation : null,
  };
}
