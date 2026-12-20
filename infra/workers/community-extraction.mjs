// Server-only adapter for private KW-901 extraction jobs.
export async function claimCommunityExtractions(db, limit = 1) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 4) throw new Error("Invalid claim");
  const { rows } = await db.query("select * from kw_community.claim_extractions($1)", [limit]);
  return rows;
}

export async function settleCommunityExtraction(db, row, outcome, result = {}) {
  const { rows } = await db.query(
    "select kw_community.settle_extraction($1,$2,$3,$4,$5,$6) as state",
    [
      row.id,
      row.lease_token,
      outcome,
      result.model ?? null,
      result.candidates ? JSON.stringify(result.candidates) : null,
      result.error ?? null,
    ],
  );
  return rows[0].state;
}

export async function runCommunityExtractionBatch(db, handler, { limit = 1, timeoutMs = 10000 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 4 ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 20000 ||
      typeof handler !== "function") throw new Error("Invalid worker configuration");
  const rows = await claimCommunityExtractions(db, limit);
  const deadline = Date.now() + timeoutMs;
  const results = await Promise.all(rows.map(async (row) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, deadline - Date.now()));
    let outcome = "success";
    let result = {};
    try {
      result = await handler({
        jobId: row.id,
        entryId: row.entry_id,
        sourceRevision: row.source_revision,
        sourceHash: row.source_hash,
        promptVersion: row.prompt_version,
        schemaVersion: row.schema_version,
        attempt: row.attempts,
      }, controller.signal);
      if (!result || !Array.isArray(result.candidates))
        outcome = "permanent";
    } catch (error) {
      outcome = error?.permanent ? "permanent" : "transient";
      result.error = error?.message?.slice(0, 300) ?? "worker_error";
    } finally {
      clearTimeout(timer);
    }
    if (controller.signal.aborted) outcome = "timeout";
    return settleCommunityExtraction(db,row,outcome,result);
  }));
  return results;
}
