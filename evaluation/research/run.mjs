import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { methods } from "./methods.mjs";
import { evaluate } from "./metrics.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const hash = (path) => createHash("sha256").update(read(path)).digest("hex");
const json = (path) => JSON.parse(read(path));
const registry = json("v1/registry.json");
const dataset = json("v1/dataset.json");
const tasks = ["identity", "fusion", "cost", "ranking", "household", "explanation"];
assert.equal(dataset.id, registry.dataset);
assert.equal(dataset.origin, "synthetic");
assert.deepEqual(dataset.allowed, ["offline-regression"]);
assert.equal(dataset.review.status, "synthetic-controls-only");
assert.equal(dataset.sha256, hash("v1/cases.json"));
assert.equal(hash("v1/registry.json"), "41754dcf29ec91acfede24b0731af952a3f78d05bd3e7441e9f2d28be82deb3f");
const cases = json("v1/cases.json");
assert.deepEqual(Object.keys(cases), tasks);
assert.deepEqual(
  registry.experiments.map((e) => e.task),
  tasks,
);
const args = process.argv.slice(2);
if (args.length > 1 || (args.length && !["--check", ...tasks].includes(args[0])))
  throw Error("Expected --check or registered task");
const results = [];
for (const experiment of registry.experiments) {
  const { task, baseline, comparison, primary, guardrail } = experiment;
  if (tasks.includes(args[0]) && task !== args[0]) continue;
  const run = (model) => evaluate(task, cases[task], methods.get(model));
  const control = run(baseline);
  const candidate = run(comparison);
  for (const result of [control, candidate]) {
    assert.ok(Object.hasOwn(result.all, primary) && Object.hasOwn(result.all, guardrail));
    assert.equal(result.all.violations ?? 0, 0);
  }
  const delta = (left, right) => (left === null || right === null ? null : right - left);
  const sliceMetric = ["falseLinks", "unsupported"].includes(primary) ? "errorPerCase" : primary;
  results.push({
    ...experiment,
    control,
    candidate,
    sliceMetric,
    primaryChange: delta(control.all[primary], candidate.all[primary]),
    stressGap: Object.fromEntries(
      [
        ["baseline", control],
        ["comparison", candidate],
      ].map(([key, r]) => [key, delta(r.standard[sliceMetric], r.stress[sliceMetric])]),
    ),
  });
}
const inputs = [
  "v1/cases.json",
  "v1/dataset.json",
  "v1/registry.json",
  "methods.mjs",
  "metrics.mjs",
  "run.mjs",
];
const report = {
  protocol: registry.protocol,
  dataset: dataset.id,
  split: registry.split,
  seed: registry.seed,
  runtime: "Node >=22, built-ins only",
  network: false,
  training: false,
  sha256: Object.fromEntries(inputs.map((file) => [file, hash(file)])),
  results,
};
const output = JSON.stringify(report, (_, v) => (typeof v === "number" ? Number(v.toFixed(8)) : v), 2) + "\n";
if (args[0] === "--check") {
  if (output !== read("v1/report.json")) throw Error("Research replay differs from recorded report");
  console.log("Research replay matched all six experiments");
} else process.stdout.write(output);
