const ratio = (n, d) => (d ? n / d : null);
const average = (values) =>
  ratio(
    values.reduce((a, b) => a + b, 0),
    values.length,
  );
const count = (rows, when) => rows.filter(when).length;

export function score(task, rows) {
  const n = rows.length;
  const answered = rows.filter((r) => r.output !== null);
  const base = { n, answered: answered.length, coverage: ratio(answered.length, n) };
  if (task === "identity" || task === "explanation") {
    const positives = count(rows, (r) => r.label);
    const asserted = count(rows, (r) => r.output === true);
    const correct = count(rows, (r) => r.output === true && r.label);
    return {
      ...base,
      positives,
      asserted,
      errorPerCase: ratio(asserted - correct, n),
      precision: ratio(correct, asserted),
      recall: ratio(correct, positives),
      [task === "identity" ? "falseLinks" : "unsupported"]: asserted - correct,
    };
  }
  if (task === "fusion") {
    // Two fixed bins. Only observed, non-abstaining forecasts contribute.
    const calibration = [false, true].map((high) => {
      const bin = answered.filter((r) => r.output >= 0.5 === high);
      return {
        n: bin.length,
        probability: average(bin.map((r) => r.output)),
        frequency: average(bin.map((r) => r.label)),
      };
    });
    return {
      ...base,
      brier: average(answered.map((r) => (r.output - r.label) ** 2)),
      calibration,
      calibrationError: ratio(
        calibration.reduce((sum, b) => (b.n ? sum + b.n * Math.abs(b.probability - b.frequency) : sum), 0),
        answered.length,
      ),
    };
  }
  if (task === "cost") {
    const errors = answered.map((r) => r.output - r.label);
    return {
      ...base,
      maeMinor: average(errors.map(Math.abs)),
      biasMinor: average(errors),
      underestimates: count(errors, (x) => x < 0),
      missingCharges: count(rows, (r) => r.input[1] === null),
    };
  }
  const allowedIndex = task === "ranking" ? 2 : 0;
  const valid = answered.filter((r) => r.input[r.output]?.[allowedIndex] === true);
  const feasible = rows.filter((r) => r.input.some((option) => option[allowedIndex]));
  const choice = {
    ...base,
    feasible: feasible.length,
    violations: answered.length - valid.length,
    agreement: ratio(
      count(feasible, (r) => r.output === r.label),
      feasible.length,
    ),
  };
  if (task === "ranking") return choice;
  if (task !== "household") throw Error("Unsupported research task");
  const selected = valid.map((r) => r.input[r.output][1]);
  return {
    ...choice,
    minimumUtility: average(selected.map((xs) => Math.min(...xs))),
    meanUtility: average(selected.map(average)),
    dominated: count(valid, (r) => {
      const chosen = r.input[r.output][1];
      return r.input.some(
        ([ok, xs]) => ok && xs.every((x, i) => x >= chosen[i]) && xs.some((x, i) => x > chosen[i]),
      );
    }),
  };
}

export function evaluate(task, cases, method) {
  const rows = cases.map(([id, slice, input, label]) => ({
    id,
    slice,
    input,
    label,
    output: method(structuredClone(input)),
  }));
  const all = score(task, rows);
  const standard = score(
    task,
    rows.filter((r) => r.slice === "standard"),
  );
  const stress = score(
    task,
    rows.filter((r) => r.slice === "stress"),
  );
  const correct = (r) =>
    task === "fusion"
      ? r.output !== null && r.output !== 0.5 && Number(r.output > 0.5) === r.label
      : r.output === r.label;
  return { all, standard, stress, misses: rows.filter((r) => !correct(r)).map((r) => r.id) };
}
