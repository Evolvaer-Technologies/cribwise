import { z } from "zod";
import { EvidenceReferenceSchema, VerificationStatusSchema } from "./evidence";
import { MoneySchema } from "./financial";
import { allocateContributions, convertPeriod, moneyFromMinor } from "./money";

const name = z.string().trim().min(1).max(80);
const jurisdiction = z.enum(["England", "Wales"]);
const band = z.enum(["A", "B", "C", "D", "E", "F", "G", "H", "I"]);
const year = z.int().min(2000).max(9998);
const gbp = MoneySchema.extend({ currency: z.literal("GBP") });
const provenance = z
  .strictObject({
    source: name,
    reference: name,
    verification: VerificationStatusSchema,
    from: z.iso.date(),
    until: z.iso.date(),
  })
  .refine((x) => x.from < x.until);
export const taxArea = z.strictObject({ jurisdiction, authority: name, precept: name.nullable(), band });
export const councilTaxSnapshot = taxArea
  .extend({
    year,
    bandRecord: provenance,
    charge: provenance.safeExtend({ annual: gbp }).nullable(),
  })
  .refine((s) => s.jurisdiction === "Wales" || s.band !== "I")
  .refine((s) => s.precept !== null || !s.charge);
export type CouncilTaxSnapshot = z.infer<typeof councilTaxSnapshot>;
export const taxYearDates = (year: number) => ({ from: year + "-04-01", until: year + 1 + "-04-01" });
export function encodeCouncilTax(input: CouncilTaxSnapshot) {
  const value = "CT1:" + JSON.stringify(councilTaxSnapshot.parse(input));
  if (JSON.stringify(value).length > 1024) throw Error("Council tax summary too large");
  return value;
}
export function decodeCouncilTax(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("CT1:") || value.length > 1024) return null;
  try {
    return councilTaxSnapshot.parse(JSON.parse(value.slice(4)));
  } catch {
    return null;
  }
}

// Guidance review for the 2026/27 planning scenarios. No entitlement determination.
export const councilTaxRules = {
  England: {
    version: "eng-2026-27-v1",
    year: 2026,
    oneCounted: 25,
    allDisregarded: 50,
    students: 100,
    guidance: "https://www.gov.uk/council-tax/who-has-to-pay",
  },
  Wales: {
    version: "wls-2026-27-v1",
    year: 2026,
    oneCounted: 25,
    allDisregarded: 50,
    students: 100,
    guidance: "https://www.gov.wales/council-tax-discounts-disregards-exemptions-and-reductions",
  },
} as const;
export const councilTaxScenarios = {
  unconfirmed: "Liability unconfirmed",
  standard: "Standard household bill",
  single: "One adult living alone",
  oneCounted: "One adult counted after disregards",
  allDisregarded: "All adults disregarded",
  students: "Qualifying full-time student household",
  landlord: "Landlord liable and covers the bill",
  included: "Included in rent",
} as const;
export type TaxScenario = keyof typeof councilTaxScenarios;
const schedule = z.strictObject({
  source: EvidenceReferenceSchema,
  instalments: z.array(z.strictObject({ date: z.iso.date(), amount: gbp })).min(1),
});
type Options = {
  scenario: TaxScenario;
  shares?: Parameters<typeof allocateContributions>[1];
  bill?: z.input<typeof schedule>;
};
export function councilTaxEstimate(raw: CouncilTaxSnapshot | null, options: Options) {
  const data = councilTaxSnapshot.nullable().parse(raw);
  const scenario = z.enum(councilTaxScenariosKeys).parse(options.scenario);
  const rules = data ? councilTaxRules[data.jurisdiction] : null;
  const missing: string[] = [];
  const assumptions = [
    councilTaxScenarios[scenario],
    "Assumes unchanged circumstances for the full financial year. Confirm liability with the council.",
  ];
  if (!data) missing.push("Matched property band");
  if (data?.precept === null) missing.push("Local precept area");
  if (!data?.charge) missing.push("Applicable annual charge");
  if (data) {
    const period = taxYearDates(data.year);
    for (const record of [data.bandRecord, data.charge]) {
      if (!record) continue;
      if (record.from > period.from || record.until < period.until) missing.push("Full-year evidence");
      if (["disputed", "superseded", "withdrawn"].includes(record.verification))
        missing.push("Undisputed active evidence");
    }
  }
  const standard = !missing.length ? (data?.charge?.annual ?? null) : null;
  const covered = scenario === "included" || scenario === "landlord";
  if (scenario === "unconfirmed") missing.push("Household liability");
  const discountScenario = scenario === "single" ? "oneCounted" : scenario;
  let discount = 0;
  if (
    discountScenario === "oneCounted" ||
    discountScenario === "allDisregarded" ||
    discountScenario === "students"
  ) {
    if (!rules || rules.year !== data?.year) missing.push("Reviewed rules for this year");
    else {
      discount = rules[discountScenario];
      assumptions.push("Potential reduction " + discount + "% subject to council approval.");
    }
  }
  if (covered)
    assumptions.push("No separate payment budgeted. Check the tenancy agreement and any caps.");
  const annual = covered
    ? moneyFromMinor("GBP", BigInt(0))
    : standard && !missing.length
      ? moneyFromMinor(
          "GBP",
          (BigInt(standard.minorUnits) * BigInt(100 - discount) + BigInt(50)) / BigInt(100),
        )
      : null;
  const monthly = annual ? convertPeriod(annual, "year", "month") : null;
  let bill = null;
  if (options.bill) {
    const supplied = schedule.parse(options.bill);
    const period = data && taxYearDates(data.year);
    const sum = supplied.instalments.reduce((n, i) => n + BigInt(i.amount.minorUnits), BigInt(0));
    if (
      !annual ||
      !period ||
      covered ||
      sum !== BigInt(annual.minorUnits) ||
      supplied.instalments.some((i) => i.date < period.from || i.date >= period.until)
    )
      throw Error("Bill does not match the annual scenario");
    bill = supplied;
  }
  return {
    standard,
    annual,
    monthly,
    assumptions,
    missing,
    bill,
    ruleVersion: rules?.year === data?.year ? (rules?.version ?? null) : null,
    contributions: annual && options.shares ? allocateContributions(annual, options.shares) : null,
  };
}
const councilTaxScenariosKeys = Object.keys(councilTaxScenarios) as [TaxScenario, ...TaxScenario[]];
