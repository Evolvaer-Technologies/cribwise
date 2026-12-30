import pg from "pg";
import { processAccountDeletionBatch } from "../infra/workers/account-deletion.mjs";

const connectionString = process.env.KRIBWISE_DELETION_DB_URL;
if (!connectionString) {
  console.error("KRIBWISE_DELETION_DB_URL is required");
  process.exit(1);
}

const limit = Number(process.argv[2] ?? "10");
const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000, statement_timeout: 30000 });

try {
  const client=await pool.connect();
  let accounts;
  try {
    client.on("notice", notice => {
      if (notice.severity === "WARNING") {
        console.error("Account deletion reported a warning; review database logs");
        process.exitCode = 1;
      }
    });
    await client.query("set role kw_deletion_worker");
    accounts = await processAccountDeletionBatch(client, limit);
  } finally {
    client.release(true);
  }
  console.log(JSON.stringify({ processed: accounts.length }));
} catch (error) {
  console.error("Account deletion batch failed");
  process.exitCode = 1;
} finally {
  await pool.end();
}
