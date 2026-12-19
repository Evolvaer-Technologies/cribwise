import { expenseError } from "./expense-error.mjs";
import { runnerImport } from "vite";
import assert from "node:assert/strict";
import { cases, observations } from "./synthetic/v1/financial.mjs";
const { calculateTrueCost, calculationVersion } = (
  await runnerImport("./packages/contracts/true-cost/engine.ts", { configFile: false, envDir: false })
).module;
const amount = (minorUnits) =>
  minorUnits === null
    ? { status: "unknown" }
    : { status: "known", value: { currency: "GBP", minorUnits } };
const inputs = cases.map(([rent, bills]) => ({
  currency: "GBP",
  inventoryComplete: true,
  rent: {
    amount: amount(rent),
    basis: "property",
    period: "week",
    source: "advertised",
    bills: { status: "excluded" },
  },
  expenses: [
    {
      category: "bills",
      expense: {
        id: "00000000-0000-4000-8000-000000000001",
        label: "Synthetic utilities",
        amount: amount(bills),
        basis: "property",
        period: "week",
        source: "estimated",
      },
    },
  ],
}));
const results = inputs.map((input) => calculateTrueCost(input));
const complete = results.filter((r) => r.monthlyCost).length;
const correct = results.map(
  (r, i) =>
    (r.monthlyCost?.minorUnits ?? null) === cases[i][2] &&
    (r.annualisedCost?.minorUnits ?? null) === cases[i][3],
);
const expected = cases.filter((c) => c[2] !== null).length;
const accurate = correct.filter((ok, i) => ok && cases[i][2] !== null).length;
const withheld = correct.filter(
  (ok, i) => ok && cases[i][2] === null && results[i].unknownExpenseCategories.length,
).length;
const cohort = { origin: "synthetic", version: calculationVersion, currency: "GBP" };
const predictions = new Map(
  results.map((r, i) => [
    i,
    {
      ...cohort,
      scope: "home-" + i,
      period: "2026-10",
      recorded: "2026-09-30",
      minorUnits: r.monthlyCost?.minorUnits,
    },
  ]),
);
const metric = expenseError(predictions, observations, cohort);
assert.deepEqual(expenseError(predictions, observations, { ...cohort, origin: "real" }), {
  eligible: 0,
  monthlyMAEMinor: null,
});
const samples = [];
for (let i = 0; i < 1100; i++) {
  const start = performance.now();
  calculateTrueCost(inputs[i % inputs.length]);
  if (i >= 100) samples.push(performance.now() - start);
}
samples.sort((a, b) => a - b);
console.log({
  dataset: "synthetic/v1",
  calculationVersion,
  node: process.version,
  accurate,
  expected,
  complete,
  total: cases.length,
  withheld,
  missing: cases.length - expected,
  ...metric,
  observations: observations.length,
  p50ms: samples[499],
  p95ms: samples[949],
});
assert.equal(accurate, expected);
assert.equal(withheld, cases.length - expected);
assert.deepEqual(metric, { eligible: 2, monthlyMAEMinor: 1500 });
