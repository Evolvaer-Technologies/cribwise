import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { methods } from "./methods.mjs";
import { score, evaluate } from "./metrics.mjs";

const cases = JSON.parse(readFileSync(new URL("v1/cases.json", import.meta.url)));
const command = (arg) =>
  spawnSync(process.execPath, [fileURLToPath(new URL("run.mjs", import.meta.url)), arg], {
    encoding: "utf8",
  });
test("review inventory has distinct case IDs, known strata and bounded artificial labels", () => {
  const ids = new Set();
  for (const [task, rows] of Object.entries(cases)) {
    assert.equal(rows.length, 5);
    for (const [id, slice, input, label] of rows) {
      assert.match(id, /^[ifcrhe][1-5]$/);
      assert.ok(!ids.has(id));
      ids.add(id);
      assert.ok(["standard", "stress"].includes(slice));
      if (task === "identity" || task === "explanation") assert.equal(typeof label, "boolean");
      if (task === "fusion") {
        assert.ok([0, 1].includes(label));
        for (const [source, v] of input) {
          assert.ok([0, 1].includes(v));
          assert.equal(new Map(input).get(source), v);
        }
      }
      if (task === "cost")
        for (const x of [...input, label]) assert.ok(x === null || (Number.isSafeInteger(x) && x >= 0));
      if (task === "ranking" || task === "household") {
        const allowed = task === "ranking" ? 2 : 0;
        if (label === null) assert.ok(input.every((x) => !x[allowed]));
        else assert.equal(input[label][allowed], true);
      }
      if (task === "household")
        for (const [, scores] of input) {
          assert.equal(scores.length, input[0][1].length);
          assert.ok(scores.every((s) => Number.isInteger(s) && s >= 0 && s <= 10));
        }
    }
  }
  assert.equal(ids.size, 30);
});
test("abstention affects recall and coverage without inventing precision", () => {
  const r = score("identity", [{ output: null, label: true }]);
  assert.equal(r.precision, null);
  assert.equal(r.recall, 0);
  assert.equal(r.coverage, 0);
});
test("hand-scored calibration, incomplete inputs and empty denominator", () => {
  const r = score("fusion", [
    { output: 0.25, label: 0 },
    { output: 0.75, label: 1 },
    { output: null, label: 1 },
  ]);
  assert.equal(r.brier, 0.0625);
  assert.equal(r.calibrationError, 0.25);
  assert.equal(r.coverage, 2 / 3);
  assert.equal(score("fusion", []).brier, null);
});
test("duplicating consistent sources changes raw voting only", () => {
  const inputs = [
    ["a", 0],
    ["b", 1],
  ];
  for (const id of ["majority/1", "one-source-one-vote/1"]) {
    const predict = methods.get(id);
    assert.equal(predict(inputs), 0.5);
    assert.equal(predict([...inputs, inputs[0]]), id === "majority/1" ? 1 / 3 : 0.5);
    assert.equal(predict([]), null);
  }
});
test("cost tracks missing charges, signed bias and magnitude separately", () => {
  const r = evaluate("cost", cases.cost, methods.get("known-charges/1"));
  assert.equal(r.all.missingCharges, 1);
  assert.equal(r.all.biasMinor, -3000);
  assert.equal(r.all.maeMinor, 5400);
  assert.deepEqual(r.misses, ["c3", "c4", "c5"]);
});
test("infeasible choices are never rewarded", () => {
  for (const id of ["minimum-rent/1", "rent-plus-travel/1", "mean/1", "maximin/1"]) {
    const ranking = id.includes("rent");
    const input = ranking ? [[1, 1, false]] : [[false, [10, 10]]];
    assert.equal(methods.get(id)(input), null);
    const r = score(ranking ? "ranking" : "household", [{ input, output: 0, label: null }]);
    assert.equal(r.violations, 1);
    assert.equal(r.agreement, null);
  }
});
test("household metrics detect Pareto domination and exclude forbidden alternatives", () => {
  const input = [
    [true, [1, 1]],
    [true, [1, 2]],
    [false, [10, 10]],
  ];
  assert.equal(score("household", [{ input, label: 1, output: 0 }]).dominated, 1);
  assert.equal(score("household", [{ input, label: 1, output: 1 }]).dominated, 0);
});
test("a valid citation with a changed value or field fails grounding", () => {
  const exact = methods.get("exact-claim/1");
  for (const [, , input, label] of cases.explanation) assert.equal(exact(input), label);
});
test("runner rejects arbitrary inputs and supports isolated replay", () => {
  assert.notEqual(command("external.json").status, 0);
  const result = JSON.parse(command("fusion").stdout);
  assert.deepEqual(
    result.results.map((e) => e.id),
    ["R1-02"],
  );
});
