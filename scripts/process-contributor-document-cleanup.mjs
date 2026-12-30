import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { runContributorDocumentCleanupBatch } from "../infra/workers/contributor-document-cleanup.mjs";

const connectionString = process.env.KRIBWISE_CONTRIBUTOR_CLEANUP_DB_URL;
const storageUrl = process.env.KRIBWISE_CONTRIBUTOR_STORAGE_URL;
const storageKey = process.env.KRIBWISE_CONTRIBUTOR_STORAGE_KEY;
if (!connectionString || !storageUrl || !storageKey) {
  console.error("Contributor cleanup worker configuration is incomplete");
  process.exit(1);
}

const batchSize = Number(process.argv[2] ?? "4");
if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 4) {
  console.error("Invalid contributor cleanup batch size");
  process.exit(1);
}

try {
  const dbUrl = new URL(connectionString);
  const local = ["127.0.0.1", "localhost"].includes(dbUrl.hostname);
  if (!["postgres:", "postgresql:"].includes(dbUrl.protocol) ||
      (!local && dbUrl.searchParams.get("sslmode") !== "verify-full"))
    throw new Error();
} catch {
  console.error("Invalid contributor cleanup database URL or TLS mode");
  process.exit(1);
}

let parsedStorageUrl;
try {
  parsedStorageUrl = new URL(storageUrl);
  const local = ["127.0.0.1", "localhost"].includes(parsedStorageUrl.hostname);
  if ((!local && parsedStorageUrl.protocol !== "https:") ||
      (local && !["http:", "https:"].includes(parsedStorageUrl.protocol)) ||
      parsedStorageUrl.username || parsedStorageUrl.password ||
      parsedStorageUrl.pathname !== "/" || parsedStorageUrl.search || parsedStorageUrl.hash)
    throw new Error();
} catch {
  console.error("Invalid contributor cleanup Storage URL");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000,
});
const fetchWithDeadline = (input, init = {}) => {
  const timeout = AbortSignal.timeout(10000);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(input, { ...init, signal });
};
const storageClient = createClient(parsedStorageUrl.origin, storageKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchWithDeadline },
});

try {
  const client = await pool.connect();
  try {
    await client.query("set role kw_contributor_cleanup_worker");
    const results = await runContributorDocumentCleanupBatch(
      client,
      storageClient.storage.from("contributor-verification"),
      { limit: batchSize },
    );
    const counts = Object.fromEntries(
      [...new Set(results)].map((state) => [
        state,
        results.filter((result) => result === state).length,
      ]),
    );
    console.log(JSON.stringify({ processed: results.length, results: counts }));
    if (results.some((state) => ["ambiguous", "unavailable", "retry", "lost"].includes(state)))
      process.exitCode = 1;
  } finally {
    client.release(true);
  }
} catch {
  console.error("Contributor cleanup batch failed; inspect worker and database logs");
  process.exitCode = 1;
} finally {
  await pool.end();
}
