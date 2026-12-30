import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { purgeContributorDocument } from "../workers/contributor-document-storage.mjs";

test("permanent version removal uses the disposable Supabase Storage API", {
  timeout: 60000,
  skip: process.env.KW_SUPABASE_CI !== "1",
}, async t => {
  const url = new URL(process.env.API_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.ok(process.env.SERVICE_ROLE_KEY);
  const client = createClient(url.toString(), process.env.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const storage = client.storage.from("contributor-verification");
  const path = `cleanup-test/${randomUUID()}.pdf`;
  const neighbor = `${path}.other`;
  t.after(async () => {
    await Promise.all([
      purgeContributorDocument(storage, path),
      purgeContributorDocument(storage, neighbor),
    ]);
  });
  const upload = (key, body, upsert = false) => storage.upload(key, new Blob([body], {
    type: "application/pdf",
  }), { upsert, contentType: "application/pdf" });
  for (const [key, body, upsert] of [[path, "first", false], [path, "second", true], [neighbor, "neighbor", false]]) {
    const result = await upload(key, body, upsert);
    assert.equal(result.error, null);
  }
  assert.equal((await storage.remove([path])).error, null);
  const list = async key => {
    const result = await storage.listV2({
      prefix: key, exactMatch: true, noncurrentVersions: "include", deleteMarkers: "include",
    });
    assert.equal(result.error, null);
    return result.data.objects;
  };
  const before = await list(path);
  assert.equal(before.length, 3);
  assert.equal(before.filter(object => object.is_delete_marker).length, 1);
  await purgeContributorDocument(storage, path, { pageSize: 1 });
  assert.deepEqual(await list(path), []);
  assert.equal((await list(neighbor)).length, 1);
  await purgeContributorDocument(storage, path);
  await purgeContributorDocument(storage, neighbor);
  assert.deepEqual(await list(neighbor), []);
});
