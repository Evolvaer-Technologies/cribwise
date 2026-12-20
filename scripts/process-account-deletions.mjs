import pg from "pg";
import { processAccountDeletionBatch } from "../infra/workers/account-deletion.mjs";

const connectionString = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error("SUPABASE_DB_URL or DATABASE_URL is required");
  process.exit(1);
}

const limit = Number.parseInt(process.argv[2] ?? "10", 10);
const pool = new pg.Pool({ connectionString, max: 1 });

try {
  const accounts = await processAccountDeletionBatch(pool, limit);
  console.log(JSON.stringify({ processed: accounts.length, accounts }));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Account deletion batch failed");
  process.exitCode = 1;
} finally {
  await pool.end();
}
