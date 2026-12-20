// In-memory only. Scope identifies the exact payer, property and expense bundle.
export function expenseError(predictions, observations, { origin, version, currency }) {
  if (!["synthetic", "real"].includes(origin) || !version || !currency)
    throw Error("Specify an isolated cohort");
  const totals = new Map();
  const eligible = observations.filter(
    (o) =>
      o.origin === origin &&
      o.consent === true &&
      o.complete === true &&
      o.verified === true &&
      o.currency === currency &&
      Number.isSafeInteger(o.actual) &&
      o.actual >= 0,
  );
  for (const o of eligible) totals.set(o.index, (totals.get(o.index) ?? 0) + 1);
  let count = 0,
    sum = BigInt(0);
  for (const o of eligible) {
    const p = predictions.get(o.index);
    if (
      !p ||
      totals.get(o.index) !== 1 ||
      p.origin !== origin ||
      p.version !== version ||
      !p.scope ||
      p.scope !== o.scope ||
      p.currency !== currency ||
      !Number.isSafeInteger(p.minorUnits) ||
      p.minorUnits < 0 ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(p.period) ||
      p.period !== o.period ||
      !/^\d{4}-\d\d-\d\d$/.test(p.recorded) ||
      !Number.isFinite(Date.parse(p.recorded)) ||
      new Date(p.recorded).toISOString().slice(0, 10) !== p.recorded ||
      p.recorded >= p.period + "-01"
    )
      continue;
    sum += BigInt(Math.abs(p.minorUnits - o.actual));
    count++;
  }
  return { eligible: count, monthlyMAEMinor: count ? Number(sum) / count : null };
}
