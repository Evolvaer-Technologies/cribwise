import { reconcileBackgroundBatch } from "../infra/workers/background-processing.mjs";

const dbUrl = process.env.KRIBWISE_BACKGROUND_DB_URL;
const limit = Number(process.argv[2] ?? "4");

try {
  const result = await reconcileBackgroundBatch({ dbUrl, limit });
  console.log(JSON.stringify(result));
} catch {
  console.error("Background processing batch failed");
  process.exit(1);
}
