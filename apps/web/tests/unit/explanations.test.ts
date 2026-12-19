import { expect, test } from "vitest";
import { explainFact, explanationFact, type ExplanationFact } from "@evolvaer/contracts";
import { comparisonFacts } from "@/lib/comparison-explanations";
import { oak } from "../fixtures";

const recordId = "cf4bfc27-88cd-4cb8-8a77-c60040f11927";
const evidence = [{ recordId, revision: 1 }];
const amount = { currency: "GBP", minorUnits: 123405 };
const calculated = { amount, calculation: "result-7", evidence };

test.each<[ExplanationFact, string]>([
  [{ topic: "epc", grade: "C", evidence }, "rating of C"],
  [{ topic: "councilTax", jurisdiction: "Wales", band: "I", evidence }, "band I"],
  [{ topic: "bills", included: "partial", evidence }, "some bills"],
  [{ topic: "deposit", amount, evidence }, "£1,234.05"],
  [{ topic: "weekly", ...calculated }, "£1,234.05"],
  [{ topic: "monthly", ...calculated }, "£1,234.05"],
  [{ topic: "contract", ...calculated }, "£1,234.05"],
  [{ topic: "difference", period: "contract", ...calculated }, "£1,234.05 over the contract"],
  [{ topic: "commute", period: "week", ...calculated }, "£1,234.05 per week"],
  [{ topic: "utilities", period: "month", ...calculated }, "£1,234.05 per month"],
])("version 1 preserves the supplied fact for %s", (fact, expected) => {
  const simple = explainFact(fact);
  expect(simple).toEqual(explainFact(fact, "simple"));
  expect(simple).toMatchObject({ version: 1, template: fact.topic, evidence,
    calculation: "calculation" in fact ? calculated.calculation : null });
  expect(simple.text).toContain(expected);
  const detailed = explainFact(fact, "detailed");
  expect(detailed.text.startsWith(simple.text + " ")).toBe(true);
  expect(detailed.text.match(/£/g)?.length ?? 0).toBe(expected.includes("£") ? 1 : 0);
});

test("missing deposits stay unknown while a zero deposit is explicit", () => {
  const deposit = (value: number | null) =>
    explainFact(comparisonFacts({ ...oak, deposit: value }, "deposit")[0]);
  expect(deposit(null).template).toBe("missing");
  expect(deposit(null).text).not.toContain("£");
  expect(deposit(0).text).toContain("£0.00");
});

test("the same cost outputs drive both period explanations", () => {
  const facts = comparisonFacts({ ...oak, rent: 100.01, bills: 0.01 }, "weekly");
  expect(facts.map(f => explainFact(f).text)).toEqual([
    "The weekly price is £100.02.", "The monthly price is £433.42.",
  ]);
});

test("conflicts retain distinct evidence without asserting a winning amount", () => {
  const refs = [...evidence, { recordId, revision: 2 }];
  const fact = { topic: "conflict", field: "deposit", evidence: refs } as const;
  const result = explainFact(fact, "detailed");
  expect(result.evidence).toEqual(refs);
  expect(result.text).toContain("disagree");
  expect(result.text).not.toContain("£");
  expect(explanationFact.safeParse({ ...fact, evidence: [...evidence, ...evidence] }).success).toBe(false);
  expect(explanationFact.safeParse({ ...fact, amount }).success).toBe(false);
});

test.each([
  { topic: "weekly", amount, evidence },
  { topic: "contract", ...calculated, evidence: [] },
  { topic: "deposit", amount: { ...amount, minorUnits: -1 }, evidence },
  { topic: "monthly", ...calculated, amount: { ...amount, currency: "USD" } },
  { topic: "epc", grade: "H", evidence },
  { topic: "councilTax", jurisdiction: "England", band: "I", evidence },
])("rejects unsupported or untraceable facts %s", input => {
  expect(explanationFact.safeParse(input).success).toBe(false);
});
