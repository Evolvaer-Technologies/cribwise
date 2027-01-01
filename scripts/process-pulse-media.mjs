import { processPulseMediaBatch } from "../infra/workers/pulse-media.mjs";

const dbUrl = process.env.KRIBWISE_PULSE_DB_URL;
const storageUrl = process.env.KRIBWISE_PULSE_STORAGE_URL;
const storageKey = process.env.KRIBWISE_PULSE_STORAGE_KEY;
const limit = Number(process.argv[2] ?? "4");

if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
  console.error("Invalid Pulse media batch size");
  process.exit(1);
}
try {
  const processed = await processPulseMediaBatch({ dbUrl, storageUrl, storageKey, limit });
  console.log(JSON.stringify({ processed }));
} catch {
  console.error("Pulse media batch failed");
  process.exit(1);
}
