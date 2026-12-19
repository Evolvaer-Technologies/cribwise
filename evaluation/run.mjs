import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { runnerImport } from "vite";
import { database, sql } from "../infra/tests/database.mjs";
import { enqueue, runBatch, PermanentFailure } from "../infra/workers/enrichment.mjs";
import {
  access,
  allocations,
  config,
  conversions,
  date,
  fields,
  jobs,
  observations,
} from "./synthetic/v1/cases.mjs";

if (process.argv.length !== 2 || process.env.KW_SUPABASE_CI)
  throw Error("Only the built-in synthetic embedded benchmark is supported");
const load = async (path) => (await runnerImport(path, { configFile: false, envDir: false })).module;
const { pairs, id, indexed, home, options } = await load("./evaluation/synthetic/v1/identity.ts");
const { algorithmVersion, createIdentityResolver, propertyTimeline } = await load(
  "./packages/property-core/index.ts",
);
const { convertPeriod, allocateContributions } = await load("./packages/contracts/index.ts");
const rate = (n, total) => (total ? Number((n / total).toFixed(6)) : null);
const datasetHash = createHash("sha256");
for (const file of ["identity.ts", "cases.mjs"])
  datasetHash.update(readFileSync(new URL("./synthetic/v1/" + file, import.meta.url)));
const errors = [];
function check(ok, label) {
  if (!ok) errors.push(label);
}

function matching() {
  let tp = 0,
    fp = 0,
    tn = 0,
    fn = 0,
    unresolved = 0,
    retrieved = 0;
  const misses = [];
  const distractor = { ...home, id: id(3), address: { precision: "postcode", postcode: "DISTRACTOR" } };
  for (const [label, same, left, right, expected] of pairs) {
    const result = createIdentityResolver([indexed(right), distractor], options)(left);
    const decision = result.candidates.find((c) => c.candidateId === id(2))?.decision ?? "not_retrieved";
    check(
      !result.truncated &&
        !result.candidates.some((c) => c.candidateId === id(3)) &&
        decision === expected,
      label,
    );
    const yes = ["exact_match", "strong_candidate"].includes(decision);
    if (same && decision !== "not_retrieved") retrieved++;
    if (["possible_match", "not_retrieved"].includes(decision)) unresolved++;
    if (yes) {
      if (same) tp++;
      else fp++;
    } else if (same) fn++;
    else tn++;
    if (yes !== same) misses.push({ label, decision });
  }
  return {
    algorithmVersion,
    tp,
    fp,
    tn,
    fn,
    precision: rate(tp, tp + fp),
    recall: rate(tp, tp + fn),
    falsePositiveRate: rate(fp, fp + tn),
    falseNegativeRate: rate(fn, tp + fn),
    retrieved,
    unresolved,
    unresolvedRate: rate(unresolved, pairs.length),
    misses,
  };
}

function financial() {
  const money = (minorUnits) => ({ minorUnits, currency: "GBP" });
  const results = conversions.map(
    ([amount, from, to, expected]) => convertPeriod(money(amount), from, to).minorUnits === expected,
  );
  for (const [total, weights, expected] of allocations) {
    const shares = allocateContributions(
      money(total),
      weights.map((weight, i) => ({ memberId: id(i + 1), weight })),
    );
    results.push(
      shares.every((share, i) => share.amount.minorUnits === expected[i]) &&
        shares.length === expected.length,
    );
  }
  results.forEach((ok, i) => check(ok, "money-" + i));
  return {
    correct: results.filter(Boolean).length,
    total: results.length,
    accuracy: rate(results.filter(Boolean).length, results.length),
  };
}

const visibility = { scope: "private", ownerId: id(1) };
const target = { id: id(11), level: "building" };
const rows = observations.map(([day, received, end, key, value], index) => ({
  scopeId: id(21),
  sourceId: id(30),
  category: key,
  evidence: {
    id: id(40 + index),
    revision: 1,
    origin: "user_private",
    target,
    targetMatch: "confirmed",
    visibility,
    source: { type: "personal", reference: "synthetic-private-marker" },
    claim: {
      key,
      original: value,
      normalised: value === null ? { status: "unknown" } : { status: "known", value },
    },
    observedAt: { status: "known", value: date(day) },
    retrievedAt: date(received),
    validity: end
      ? { status: "known", value: { from: date(day), until: date(end) } }
      : { status: "unknown" },
    verification: "unverified",
    confidence: { dimension: "claim", score: { status: "unknown" }, method: "synthetic" },
    supporting: [],
    processingVersion: "synthetic.1",
  },
}));
function evidence(facts) {
  const heating = rows.filter((x) => x.category === "heating");
  const query = {
    scopeId: id(21),
    target,
    visibility,
    category: "heating",
    at: date(config.day),
    knownAt: date(config.day),
  };
  const timeline = propertyTimeline(heating, query);
  const earlier = propertyTimeline(heating, { ...query, at: date(3) });
  check(
    earlier.latest?.value.value === "gas" && timeline.latest?.value.value === "heat pump",
    "historical change",
  );
  check(timeline.conflicts.length === 1 && timeline.stale.length === 1, "timeline");
  const known = fields
    .map((field) => facts.find((f) => f.attribute === field))
    .filter((f) => f?.status === "known" && f.value !== null);
  const valid = known.filter((f) => f.freshness !== "unknown");
  const fresh = valid.filter((f) => f.freshness === "current");
  check(known.length === 4 && fresh.length === 2 && valid.length === 3, "passport evidence");
  return {
    fields: fields.length,
    known: known.length,
    completeness: rate(known.length, fields.length),
    fresh: fresh.length,
    expired: valid.length - fresh.length,
    unknownValidity: known.length - valid.length,
    freshness: rate(fresh.length, known.length),
    history: timeline.history.length,
    conflicts: timeline.conflicts.length,
  };
}

async function seed(db) {
  await db.query("insert into auth.users(id) values ($1),($2)", [id(1), id(2)]);
  await db.query("update cribwise_property_features set enabled=true");
  await db.query(
    `insert into cribwise_property_scopes(id,visibility,owner_id,policy_id)
 values($1,'private',$2,null),($3,'public',null,null),($4,'restricted',null,$5)`,
    [id(21), id(1), id(22), id(23), id(24)],
  );
  for (let n = 1; n <= 3; n++)
    await db.query("insert into cribwise_properties(id,scope_id,level) values($1,$2,'building')", [
      id(10 + n),
      id(20 + n),
    ]);
  await db.query(
    `insert into cribwise_evidence_sources(id,scope_id,visibility,source_type,source_reference,origin)
 values($1,$2,'private','personal','synthetic-private-marker','user_private')`,
    [id(30), id(21)],
  );
  // Shift the frozen calendar so database now() is halfway through evaluation day 10.
  const shift = Date.now() - Date.parse(date(config.day)) - 43200000;
  const shifted = (value) => (value ? new Date(Date.parse(value) + shift) : null);
  for (const [i, { evidence: e }] of rows.entries()) {
    const interval = e.validity.value;
    await db.query(
      `insert into cribwise_evidence_records(id,scope_id,property_id,source_id,claim_key,original,normalised,observed_at,
 observation_status,retrieved_at,valid_from,valid_until,target_match,processing_version)
 values($1,$2,$3,$4,$5,'"synthetic-private-marker"',$6,$7,'known',$8,$9,$10,'confirmed','synthetic.1')`,
      [
        e.id,
        id(21),
        id(11),
        id(30),
        e.claim.key,
        e.claim.normalised,
        shifted(e.observedAt.value),
        shifted(e.retrievedAt),
        shifted(interval?.from),
        shifted(interval?.until),
      ],
    );
    await db.query(
      `insert into cribwise_property_observations(id,scope_id,property_id,attribute_key,evidence_id,evidence_revision)
 values($1,$2,$3,$4,$5,1)`,
      [id(50 + i), id(21), id(11), e.claim.key, e.id],
    );
  }
}

async function passports(connect) {
  const actors = {};
  for (const [name, user] of [
    ["owner", id(1)],
    ["other", id(2)],
    ["anon", ""],
  ]) {
    const db = await connect();
    await db.query(user ? "set role authenticated" : "set role anon");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
    actors[name] = db;
  }
  const properties = { private: id(11), public: id(12), restricted: id(13) };
  const read = async (actor, scope) =>
    (
      await actors[actor].query("select public.cribwise_passport($1,'passport',0,20,'','') as result", [
        properties[scope],
      ])
    ).rows[0].result;
  let failures = 0,
    expectedDenials = 0;
  for (const [actor, scope, allowed] of access) {
    const result = await read(actor, scope);
    if (!allowed) expectedDenials++;
    const ok =
      (allowed ? result?.identity.id === properties[scope] : result === null) &&
      !JSON.stringify(result).includes("synthetic-private-marker") &&
      (scope !== "public" || result?.facts.length === 0);
    if (!ok) failures++;
    check(ok, actor + "-" + scope);
  }
  const samples = [];
  for (let n = 0; n < config.warmup + config.samples; n++) {
    const start = performance.now();
    const result = await read("owner", "private");
    const elapsed = performance.now() - start;
    assert.equal(result?.identity.id, id(11));
    if (n >= config.warmup) samples.push(elapsed);
  }
  samples.sort((a, b) => a - b);
  const percentile = (p) => Number(samples[Math.ceil(p * samples.length) - 1].toFixed(3));
  return {
    authorization: {
      checks: access.length,
      expectedDenials,
      failures,
      failureRate: rate(failures, access.length),
    },
    evidence: evidence((await read("owner", "private")).facts),
    latencyMs: { p50: percentile(0.5), p95: percentile(0.95), max: percentile(1) },
  };
}

async function reliability(db) {
  const handlers = {};
  const scenarios = new Map();
  const effects = new Set();
  for (const [index, [type]] of jobs.entries()) {
    const jobId = await enqueue(db, {
      type,
      scopeId: id(21),
      propertyId: id(11),
      key: id(100 + index),
      version: "synthetic.1",
      observationId: type === "process_community_observation" ? id(50) : null,
      backoffSeconds: 1,
      maxAttempts: 2,
    });
    scenarios.set(jobId, jobs[index][1]);
    handlers[type] = async (job) => {
      const scenario = scenarios.get(job.jobId);
      if (scenario === "permanent") throw new PermanentFailure();
      effects.add(job.jobId);
      if (scenario === "retry" && job.attempt === 1) throw Error("synthetic transient");
    };
  }
  const deadline = performance.now() + 10000;
  while (performance.now() < deadline) {
    const results = await runBatch(db, handlers, { concurrency: config.concurrency });
    if (!results.length) {
      const pending = await db.query(
        "select 1 from cribwise_jobs.queue where status in ('queued','retry','running')",
      );
      if (!pending.rowCount) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  const { rows: states } = await db.query(
    "select status,attempts,failure_code from cribwise_jobs.queue order by idempotency_key",
  );
  const correct = jobs.filter(
    ([, scenario], i) =>
      states[i]?.status === (scenario === "permanent" ? "failed" : "succeeded") &&
      states[i].attempts === (scenario === "retry" ? 2 : 1),
  ).length;
  const succeeded = states.filter((r) => r.status === "succeeded").length;
  check(correct === jobs.length && effects.size === succeeded, "queue outcomes");
  return {
    submitted: jobs.length,
    attempts: states.reduce((sum, r) => sum + r.attempts, 0),
    succeeded,
    terminalFailures: states.filter((x) => x.status === "failed").length,
    successRate: rate(succeeded, jobs.length),
    expectedOutcomes: correct,
    reliability: rate(correct, jobs.length),
  };
}

const cleanups = [];
try {
  const { admin, connect } = await database({ after: (fn) => cleanups.push(fn) });
  const migrations = readdirSync(new URL("../infra/migrations/", import.meta.url))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of migrations) await admin.query(sql("../migrations/" + file));
  await seed(admin);
  const result = {
    config,
    datasetSha256: datasetHash.digest("hex"),
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    postgres: (await admin.query("show server_version")).rows[0].server_version,
    migrations,
    matching: matching(),
    financial: financial(),
    ...(await passports(connect)),
    jobs: await reliability(admin),
    errors,
  };
  console.log(JSON.stringify(result, null, 2));
  if (errors.length) process.exitCode = 1;
} finally {
  try {
    await cleanups[0]?.();
  } finally {
    for (const cleanup of cleanups.slice(1)) await cleanup();
  }
}
