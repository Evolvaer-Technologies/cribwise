// Each method sees only the input tuple. No labels, slice names or other examples.
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
function best(options, score, allowed) {
  let winner = null,
    value = -Infinity;
  options.forEach((option, index) => {
    if (!allowed(option)) return;
    const next = score(option);
    if (next > value) {
      winner = index;
      value = next;
    }
  });
  return winner;
}
const vote = (claims) => (claims.length ? mean(claims.map(([, v]) => v)) : null);
const rank = (factor) => (options) =>
  best(
    options,
    ([rent, minutes]) => -rent - factor * minutes,
    (option) => option[2],
  );
const optimise = (score) => (options) =>
  best(
    options,
    ([, utilities]) => score(utilities),
    (option) => option[0],
  );

export const methods = new Map([
  ["exact-address/1", ([a, u, b, v]) => a === b && u === v],
  ["require-unit/1", ([a, u, b, v]) => (a !== b ? false : u === null || v === null ? null : u === v)],
  ["majority/1", vote],
  ["one-source-one-vote/1", (claims) => vote([...new Map(claims)])],
  ["rent/1", ([rent]) => rent],
  ["known-charges/1", ([rent, charge]) => rent + (charge ?? 0)],
  ["minimum-rent/1", rank(0)],
  ["rent-plus-travel/1", rank(100)],
  ["mean/1", optimise(mean)],
  ["maximin/1", optimise((values) => Math.min(...values))],
  ["reference-exists/1", ([rows, id]) => rows.some(([source]) => source === id)],
  [
    "exact-claim/1",
    ([rows, id, key, value]) => rows.some(([s, k, v]) => s === id && k === key && v === value),
  ],
]);
