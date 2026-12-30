import assert from "node:assert/strict";
import { test } from "node:test";
import { runContributorDocumentCleanupBatch } from "../workers/contributor-document-cleanup.mjs";

const job = {
  outcome: "claimed",
  job_id: "job-1",
  kind: "review",
  account: "account-1",
  listing_id: "listing-1",
  object_key: "owner/document.pdf",
  attempts: 1,
  lease_token: "lease-1",
};

function fakeDb({
  claimRows = [job],
  finalize = "completed",
  finalizeError,
  fail = "retry",
} = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("claim_cribwise_contributor_cleanup")) return { rows: claimRows };
      if (sql.includes("finalize_cribwise_contributor_cleanup") && finalizeError)
        throw finalizeError;
      if (sql.includes("finalize_cribwise_contributor_cleanup"))
        return { rows: [{ state: finalize }] };
      if (sql.includes("fail_cribwise_contributor_cleanup"))
        return { rows: [{ state: fail }] };
      throw new Error("Unexpected database call");
    },
  };
}

function fakeStorage({ error = null } = {}) {
  const calls = [];
  return {
    calls,
    async listV2(options) {
      calls.push({ method: "list", options });
      return error
        ? { data: null, error }
        : { data: { objects: [], folders: [], hasNext: false }, error: null };
    },
    async remove() {
      throw new Error("Unexpected removal");
    },
  };
}

test("worker purges exact keys and finalizes each claimed job", async () => {
  const db = fakeDb();
  const storage = fakeStorage();
  assert.deepEqual(await runContributorDocumentCleanupBatch(db, storage), ["completed"]);
  assert.deepEqual(storage.calls[0].options, {
    prefix: job.object_key,
    exactMatch: true,
    noncurrentVersions: "include",
    deleteMarkers: "include",
    limit: 100,
  });
  assert.equal(db.calls[1].sql.includes("finalize_cribwise_contributor_cleanup"), true);
  assert.deepEqual(db.calls[1].params, [job.job_id, job.lease_token]);
});

test("worker records a retry after Storage failure and reports ambiguous jobs", async () => {
  const failedDb = fakeDb();
  const failedStorage = fakeStorage({ error: new Error("provider unavailable") });
  assert.deepEqual(await runContributorDocumentCleanupBatch(failedDb, failedStorage), ["retry"]);
  assert.equal(failedDb.calls[1].sql.includes("fail_cribwise_contributor_cleanup"), true);
  assert.deepEqual(failedDb.calls[1].params, [job.job_id, job.lease_token, "storage"]);

  const ambiguousDb = fakeDb({ claimRows: [{ ...job, outcome: "ambiguous", lease_token: null }] });
  const unusedStorage = fakeStorage();
  assert.deepEqual(await runContributorDocumentCleanupBatch(ambiguousDb, unusedStorage), ["ambiguous"]);
  assert.equal(ambiguousDb.calls.length, 1);
  assert.equal(unusedStorage.calls.length, 0);
});

test("worker reports retry when database finalization is unconfirmed", async () => {
  const db = fakeDb({ finalizeError: new Error("database unavailable") });
  assert.deepEqual(await runContributorDocumentCleanupBatch(db, fakeStorage()), ["retry"]);
  assert.deepEqual(db.calls[2].params, [job.job_id, job.lease_token, "database"]);
});

test("worker handles account jobs without a key and enforces batch bounds", async () => {
  const db = fakeDb({
    claimRows: [{ ...job, kind: "account", listing_id: null, object_key: null }],
    finalize: "more",
  });
  const storage = fakeStorage();
  assert.deepEqual(await runContributorDocumentCleanupBatch(db, storage, { limit: 1 }), ["more"]);
  assert.equal(storage.calls.length, 0);
  await assert.rejects(runContributorDocumentCleanupBatch(db, storage, { limit: 5 }), /batch size/);
});
