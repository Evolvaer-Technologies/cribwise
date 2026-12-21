// Server processes only. Inject a pg Pool restricted to the queue routines.
export const jobTypes = Object.freeze([
  "resolve_property_identity",
  "refresh_official_records",
  "refresh_location",
  "process_community_observation",
  "recalculate_derived_intelligence",
  "invalidate_insights",
  "process_intelligence_event",
  "deliver_notification_email",
]);

// Bound pool checkout plus network time. A lost response may still commit in PostgreSQL.
async function workerQuery(db, sql, args) {
  let timer;
  try {
    return await Promise.race([
      db.query(sql, args),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error()), 3000);
      }),
    ]);
  } catch {
    throw new Error("Queue operation unconfirmed");
  } finally {
    clearTimeout(timer);
  }
}

export async function enqueue(db, job) {
  if (job.type === "process_intelligence_event") {
    if (typeof job.eventId !== "string") throw new Error("Event jobs must be published transactionally");
    const { rows } = await db.query(
      "select id from cribwise_jobs.queue where event_id=$1 and job_type='process_intelligence_event'",
      [job.eventId],
    );
    if (!rows[0]) throw new Error("Proactive event job unavailable");
    return rows[0].id;
  }
  if (job.type === "deliver_notification_email") {
    if (typeof job.deliveryId !== "string")
      throw new Error("Email delivery jobs must be materialized by the notification outbox");
    const { rows } = await db.query(
      `select id from cribwise_jobs.queue
       where notification_delivery_id=$1 and job_type='deliver_notification_email'`,
      [job.deliveryId],
    );
    if (!rows[0]) throw new Error("Notification email job unavailable");
    return rows[0].id;
  }
  const { rows } = await db.query(
    `select cribwise_jobs.enqueue($1,$2,$3,$4,$5,$6,$7,coalesce($8,now()),$9,$10) as id`,
    [
      job.type,
      job.scopeId,
      job.propertyId,
      job.key,
      job.version,
      job.observationId ?? null,
      job.priority ?? 50,
      job.schedule ?? null,
      job.maxAttempts ?? 4,
      job.backoffSeconds ?? 10,
    ],
  );
  return rows[0].id;
}

export class PermanentFailure extends Error {}

// Never pass lease credentials or the queue connection into a handler.
async function execute(db, row, handler, deadline) {
  const controller = new AbortController();
  let timer;
  let outcome;
  const remaining = Math.floor(deadline - performance.now());
  if (remaining <= 0) outcome = "timeout";
  else {
    const input = Object.freeze({
      jobId: row.id,
      scopeId: row.scope_id,
      propertyId: row.property_id,
      observationId: row.observation_id,
      eventId: row.event_id,
      deliveryId: row.notification_delivery_id,
      type: row.job_type,
      version: row.processing_version,
      key: row.idempotency_key,
      attempt: row.attempts,
    });
    try {
      const timeout = new Promise((resolve) => {
        timer = setTimeout(() => {
          resolve("timeout");
          controller.abort();
        }, remaining);
      });
      outcome = await Promise.race([
        timeout,
        Promise.resolve()
          .then(() => handler(input, controller.signal))
          .then(() => "success"),
      ]);
    } catch (error) {
      outcome = error instanceof PermanentFailure ? "permanent" : "transient";
    } finally {
      clearTimeout(timer);
    }
    if (performance.now() >= deadline) outcome = "timeout";
  }
  const result = await workerQuery(db, "select cribwise_jobs.settle($1,$2,$3) as state", [
    row.id,
    row.lease_token,
    outcome,
  ]);
  return result.rows[0].state;
}

// One bounded invocation. Empty deployments never claim work.
export async function runBatch(db, handlers, { concurrency = 2, timeoutMs = 10000 } = {}) {
  const types = Object.keys(handlers);
  if (
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 4 ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 20000 ||
    types.some((type) => !jobTypes.includes(type) || typeof handlers[type] !== "function")
  )
    throw new Error("Invalid worker configuration");
  if (!types.length) return [];
  const deadline = performance.now() + timeoutMs;
  const { rows } = await workerQuery(db, "select * from cribwise_jobs.claim($1,$2)", [
    types,
    concurrency,
  ]);
  const results = await Promise.allSettled(
    rows.map((row) => execute(db, row, handlers[row.job_type], deadline)),
  );
  return results.map((result) => (result.status === "fulfilled" ? result.value : "unconfirmed"));
}
