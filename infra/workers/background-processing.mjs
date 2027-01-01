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
    // Leave queued work durable until a delivery handler can confirm success.
    return { lifecycle: lifecycle.rows[0]?.lifecycle ?? {}, settled: 0 };
  } finally {
    client.release(true);
    await db.end();
  }
}
