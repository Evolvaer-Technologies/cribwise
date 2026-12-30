import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { purgeContributorDocument } from "../workers/contributor-document-storage.mjs";

function fakeStorage(initial, { failRemoveOnce = false, ignoreRemove = false } = {}) {
  const entries = initial.map(entry => ({ ...entry }));
  const removals = [];
  const lists = [];
  return {
    entries, removals, lists,
    async listV2(options) {
      lists.push(options);
      const matching = entries.filter(entry => entry.key === options.prefix);
      const offset = Number(options.cursor ?? 0);
      const objects = matching.slice(offset, offset + options.limit);
      const next = offset + objects.length;
      return { data: { objects, folders: [], hasNext: next < matching.length,
        ...(next < matching.length ? { nextCursor: String(next) } : {}) }, error: null };
    },
    async remove(items) {
      removals.push(items);
      if (failRemoveOnce) {
        failRemoveOnce = false;
        return { data: null, error: new Error("unavailable") };
      }
      if (!ignoreRemove) for (const item of items) {
        const index = entries.findIndex(entry => entry.key === item.path && entry.version === item.versionId);
        if (index >= 0) entries.splice(index, 1);
      }
      return { data: [], error: null };
    },
  };
}

test("purges every version and delete marker across pages without touching neighboring paths", async () => {
  const path = "owner/document.pdf";
  const storage = fakeStorage([
    ...Array.from({ length: 7 }, (_, index) => ({
      key: path, version: `v${index}`, is_delete_marker: index === 3,
    })),
    { key: `${path}.other`, version: "other" },
  ]);
  await purgeContributorDocument(storage, path, { pageSize: 2 });
  assert.deepEqual(storage.entries, [{ key: `${path}.other`, version: "other" }]);
  assert.ok(storage.lists.some(list => list.cursor));
  assert.ok(storage.removals.every(batch => batch.length <= 2 &&
    batch.every(item => item.path === path && item.versionId)));
  assert.ok(storage.lists.every(list => list.exactMatch &&
    list.noncurrentVersions === "include" && list.deleteMarkers === "include"));
  assert.deepEqual(storage.lists.at(-1), {
    prefix: path, exactMatch: true, noncurrentVersions: "include",
    deleteMarkers: "include", limit: 2,
  });
  await purgeContributorDocument(storage, path, { pageSize: 2 });
});

test("storage errors are surfaced and retries are idempotent", async () => {
  const storage = fakeStorage([{ key: "a", version: "1" }], { failRemoveOnce: true });
  await assert.rejects(purgeContributorDocument(storage, "a"), /removal failed/);
  assert.equal(storage.entries.length, 1);
  await purgeContributorDocument(storage, "a");
  assert.equal(storage.entries.length, 0);
  await assert.rejects(purgeContributorDocument({
    listV2: async () => ({ data: null, error: new Error("unavailable") }),
  }, "a"), /listing failed/);
});

test("fails closed for malformed listings, wrong paths, cursor loops and unconfirmed deletion", async () => {
  const listing = data => ({ listV2: async () => ({ data, error: null }) });
  const page = objects => ({ objects, folders: [], hasNext: false });
  await assert.rejects(purgeContributorDocument(listing(page([{ key: "ab", version: "1" }])), "a"), /Unsafe/);
  await assert.rejects(purgeContributorDocument(listing(page([{ key: "a" }])), "a"), /Unsafe/);
  await assert.rejects(purgeContributorDocument(listing({
    objects: [], folders: [], hasNext: true, nextCursor: "same",
  }), "a"), /cursor/);
  const storage = fakeStorage([{ key: "a", version: "1" }], { ignoreRemove: true });
  await assert.rejects(purgeContributorDocument(storage, "a", { maxRounds: 2 }), /round limit/);
});

test("installed SDK sends list-v2 flags and version-specific remove payloads", async () => {
  const calls = [];
  let removed = false;
  const fetch = async (input, init) => {
    calls.push({ url: String(input), method: init.method, body: JSON.parse(init.body) });
    const data = init.method === "DELETE" ? [] : {
      objects: removed ? [] : [{ key: "owner/a.pdf", version: "version-1" }],
      folders: [], hasNext: false,
    };
    if (init.method === "DELETE") removed = true;
    return new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
  };
  const client = createClient("http://127.0.0.1:54321", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch },
  });
  await purgeContributorDocument(client.storage.from("contributor-verification"), "owner/a.pdf");
  assert.match(calls[0].url, /\/object\/list-v2\/contributor-verification$/);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, {
    prefix: "owner/a.pdf", exactMatch: true, noncurrentVersions: "include",
    deleteMarkers: "include", limit: 100,
  });
  assert.match(calls[1].url, /\/object\/contributor-verification$/);
  assert.equal(calls[1].method, "DELETE");
  assert.deepEqual(calls[1].body, { prefixes: [{ path: "owner/a.pdf", versionId: "version-1" }] });
  assert.equal(calls.length, 3);
});
