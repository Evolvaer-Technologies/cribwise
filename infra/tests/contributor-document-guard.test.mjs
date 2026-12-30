import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { database, sql } from "./database.mjs";

test("disabled uploads and account deletion guard handle existing Storage objects", { timeout: 60000 }, async t => {
  assert.ok(!process.env.KW_SUPABASE_CI, "This test creates a mock Storage schema");
  const { admin, connect } = await database(t);
  await admin.query(`
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[], versioning_status text default 'DISABLED');
    create table storage.objects(bucket_id text not null, owner_id text not null);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant insert on storage.objects to authenticated;
    create policy broad_insert on storage.objects for insert to authenticated with check(true);
  `);
  const migrations = readdirSync(new URL("../migrations/", import.meta.url))
    .filter(file => file.endsWith(".sql")).sort();
  for (const file of migrations) await admin.query(sql("../migrations/" + file));
  const account = randomUUID();
  await admin.query("insert into auth.users(id) values($1)", [account]);
  const user = await connect();
  await user.query("set role authenticated");
  await assert.rejects(user.query("insert into storage.objects values('contributor-verification',$1)", [account]),
    { code: "42501" });
  await user.query("insert into storage.objects values('other-bucket',$1)", [account]);
  await admin.query("insert into storage.objects values('contributor-verification',$1)", [account]);
  await assert.rejects(admin.query("delete from auth.users where id=$1", [account]),
    /Verification document cleanup required before account deletion/);
  assert.equal((await admin.query("select id from auth.users where id=$1", [account])).rowCount, 1);
  await admin.query("delete from storage.objects where bucket_id='contributor-verification' and owner_id=$1", [account]);
  assert.equal((await admin.query("delete from auth.users where id=$1", [account])).rowCount, 1);
});

test("blocked account deletion does not starve other eligible accounts", { timeout: 60000 }, async t => {
  assert.ok(!process.env.KW_SUPABASE_CI, "This test creates a mock Storage schema");
  const { admin, connect } = await database(t);
  const migrations = readdirSync(new URL("../migrations/", import.meta.url))
    .filter(file => file.endsWith(".sql")).sort();
  for (const file of migrations) await admin.query(sql("../migrations/" + file));
  await admin.query(`
    create schema storage;
    create table storage.objects(bucket_id text not null, owner_id text not null);
  `);
  const blocked = randomUUID(), ready = randomUUID();
  await admin.query("insert into auth.users(id) values($1),($2)", [blocked, ready]);
  await admin.query(`
    insert into private.cribwise_account_deletion_requests(account,requested_at,status)
    values($1,now()-interval '27 hours','requested'),($2,now()-interval '26 hours','requested')
  `, [blocked, ready]);
  await admin.query("insert into storage.objects values('contributor-verification',$1)", [blocked]);
  const worker = await connect();
  await worker.query("set role service_role");
  const warnings = [];
  worker.on("notice", notice => {
    if (notice.severity === "WARNING") warnings.push(notice.message);
  });
  const processBatch = async () => (await worker.query(
    "select private.process_cribwise_account_deletions(1) as accounts",
  )).rows[0].accounts;
  assert.deepEqual(await processBatch(), [ready]);
  assert.deepEqual(warnings, ["Account deletion blocked: verification document cleanup required"]);
  assert.equal((await admin.query(
    "select 1 from private.cribwise_account_deletion_requests where account=$1 and status='requested'", [blocked],
  )).rowCount, 1);
  assert.deepEqual(await processBatch(), []);
  assert.equal(warnings.length, 2);
  await admin.query("delete from storage.objects where bucket_id='contributor-verification' and owner_id=$1", [blocked]);
  assert.deepEqual(await processBatch(), [blocked]);
  assert.equal(warnings.length, 2);
});
