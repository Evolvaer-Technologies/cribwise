import assert from "node:assert/strict";
import { test } from "node:test";
import { reconcileBackgroundBatch } from "../workers/background-processing.mjs";

test("background reconciliation rejects missing database configuration and invalid limits", async () => {
  await assert.rejects(
    reconcileBackgroundBatch({ dbUrl: "", limit: 4 }),
    /database URL/,
  );
  await assert.rejects(
    reconcileBackgroundBatch({ dbUrl: "postgresql://unused", limit: 0 }),
    /batch limit/,
  );
});
