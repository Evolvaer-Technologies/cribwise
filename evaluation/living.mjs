// Only paired, held-out cases. No database connection, identifiers or raw data in output.
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const money = n => Number.isSafeInteger(n) && n >= 0;
const mean = values => values.reduce((a,b) => a+b,0) / values.length;
function valid(model, version, period) {
  return model?.version === version && money(model.pence) &&
    /^\d{4}-\d{2}-\d{2}$/.test(model.asOf) && Number.isFinite(Date.parse(model.asOf)) &&
    new Date(model.asOf).toISOString().slice(0,10) === model.asOf && model.asOf < period + "-01" &&
    (model.low === undefined && model.high === undefined && model.confidence === undefined ||
      money(model.low) && money(model.high) && model.low <= model.pence && model.pence <= model.high &&
      (model.confidence === undefined || typeof model.confidence === "number" && model.confidence > 0 && model.confidence < 1));
}
function metrics(rows, key) {
  const errors = rows.map(r => r[key].pence - r.actual);
  const intervals = rows.filter(r => r[key].low !== undefined);
  const nominal = intervals.filter(r => r[key].confidence !== undefined);
  const covered = r => Number(r[key].low <= r.actual && r.actual <= r[key].high);
  return {
    maePence: mean(errors.map(Math.abs)), biasPence: mean(errors),
    rmsePence: Math.sqrt(mean(errors.map(x => x*x))),
    intervalCoverage: intervals.length >= 10 ? mean(intervals.map(covered)) : null,
    calibrationGap: nominal.length >= 10 ? mean(nominal.map(r => covered(r) - r[key].confidence)) : null,
  };
}

export function compareLivingModels({ origin, baselineVersion, candidateVersion, rows }) {
  if (!["synthetic","reviewed"].includes(origin) || !baselineVersion || !candidateVersion ||
      baselineVersion === candidateVersion) throw Error("Specify separate prediction versions and cohort");
  const counts = new Map();
  for (const row of rows) counts.set(row.caseId,(counts.get(row.caseId) ?? 0)+1);
  return ["room","flat","house"].flatMap(category => {
    const paired = rows.filter(r => r.origin === origin && r.caseId && counts.get(r.caseId) === 1 &&
      r.category === category && r.consent === true && r.verified === true && r.heldOut === true &&
      r.complete === true && r.currency === "GBP" && money(r.actual) &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(r.period) && r.scope &&
      r.baseline?.scope === r.scope && r.candidate?.scope === r.scope &&
      valid(r.baseline,baselineVersion,r.period) && valid(r.candidate,candidateVersion,r.period));
    if (paired.length < 10) return [];
    const baseline = metrics(paired,"baseline");
    const candidate = metrics(paired,"candidate");
    return [{category, baselineVersion,candidateVersion, baseline,candidate,
      maeReductionPence: baseline.maePence - candidate.maePence}];
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2]) {
    console.log(JSON.stringify(compareLivingModels(JSON.parse(readFileSync(process.argv[2],"utf8"))),null,2));
  } else {
    const rows = Array.from({length:30},(_,i) => {
      const baseline = {version:"fixed",scope:"whole-home",pence:100000,asOf:"2025-12-01"};
      const uplift = [5000,0,-5000][i%3];
      return {caseId:i+1,scope:baseline.scope,category:["room","flat","house"][i%3],origin:"synthetic",
        period:"2026-01",currency:"GBP",consent:true,verified:true,complete:true,heldOut:true,
        actual:100000+uplift,baseline,candidate:{...baseline,version:"uplift",pence:105000,
          low:100000,high:110000,confidence:0.8}};
    });
    const input = {origin:"synthetic",baselineVersion:"fixed",candidateVersion:"uplift",rows};
    const result = compareLivingModels(input);
    assert.deepEqual(result.map(r => r.maeReductionPence),[5000,-5000,-5000]);
    assert.equal(result[2].candidate.intervalCoverage,0);
    assert.ok(Math.abs(result[0].candidate.calibrationGap-0.2)<1e-10);
    rows[0].consent=false;
    rows[1].candidate.asOf="2026-01-01";
    rows[2].candidate.scope="other";
    assert.deepEqual(compareLivingModels(input),[]);
    console.log("Synthetic paired-model, suppression and leakage checks passed");
  }
}
