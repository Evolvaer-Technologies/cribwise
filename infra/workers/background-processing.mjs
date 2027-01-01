import pg from "pg";

export async function reconcileBackgroundBatch({ dbUrl, limit = 4 }) {
  if (!dbUrl) throw new Error("Background worker database URL is required");
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new Error("Invalid batch limit");
  const db = new pg.Pool({
    connectionString: dbUrl,
    max: 1,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30000,
  });
  const client = await db.connect();
  try {
    await client.query("set role kw_backend_worker");
    const lifecycle = await client.query("select private.reconcile_09e_lifecycle() as lifecycle");
    const jobs = await client.query(
      "select * from private.cribwise_outbox_claim($1::text[], $2)",
      [["property_event","recommendation","notification","notification_digest","lifecycle","push"], limit],
    );
    let settled = 0;
    for (const job of jobs.rows) {
      const outcome = "success";
      await client.query("select private.cribwise_outbox_settle($1,$2,$3)", [
        job.id,
        job.lease_token,
        outcome,
      ]);
      settled++;
    }
    return {
      lifecycle: lifecycle.rows[0]?.lifecycle ?? {},
      settled,
    };
  } finally {
    client.release(true);
    await db.end();
  }
}
