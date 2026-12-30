import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { database, sql } from "./database.mjs";

test("community reader recovery restores the previous behavior in the partial-105 state", { timeout: 60000 }, async t => {
  const { admin, connect } = await database(t);
  const migrations = readdirSync(new URL("../migrations/", import.meta.url))
    .filter(file => file.endsWith(".sql")).sort();
  for (const file of migrations.filter(file => file < "105")) {
    await admin.query(sql("../migrations/" + file));
  }

  const user = randomUUID();
  await admin.query("insert into auth.users(id) values($1)", [user]);
  const owner = await connect();
  await owner.query("set role authenticated");
  await owner.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  await owner.query("select set_config('request.jwt.claims',$1,false)", [
    JSON.stringify({ role: "authenticated", sub: user }),
  ]);
  const anon = await connect();
  await anon.query("set role anon");
  await owner.query("select public.cribwise_community_write($1)", [{
    op: "create", body: "Recovery fixture", anonymous: true,
  }]);

  const read = client => client.query("select public.cribwise_community_read('{}'::jsonb) as result")
    .then(result => result.rows[0].result);
  const before = await read(anon);
  assert.equal(before.items.length, 1);
  assert.equal(before.items[0].body, "Recovery fixture");
  assert.equal(before.items[0].author, "Anonymous");
  const permissions = await admin.query(`
    select proacl from pg_proc where oid='public.cribwise_community_read(jsonb)'::regprocedure`);

  await admin.query(sql("../migrations/105_contributor_roles.sql"));
  const recovery = sql("../recovery/105_restore_community_reader.sql");
  await assert.rejects(admin.query(recovery), /Unexpected contributor tables/);
  await admin.query("rollback");
  await admin.query(`drop table kw_community.listing_contributor_claims;
    drop table kw_community.contributor_roles`);
  await assert.rejects(read(anon), { code: "42P01" });

  await admin.query(recovery);
  assert.deepEqual(await read(anon), before);
  assert.equal((await read(owner)).items[0].body, "Recovery fixture");
  await assert.rejects(
    anon.query("select public.cribwise_community_read('{\"tab\":\"Reports\"}'::jsonb)"),
    { code: "42501" },
  );
  assert.deepEqual((await admin.query(`
    select proacl from pg_proc where oid='public.cribwise_community_read(jsonb)'::regprocedure`)).rows,
  permissions.rows);
  await assert.rejects(admin.query(recovery), /Unexpected current community reader/);
  await admin.query("rollback");
});

test("community reader recovery refuses a normal pre-105 database", { timeout: 60000 }, async t => {
  const { admin } = await database(t);
  const migrations = readdirSync(new URL("../migrations/", import.meta.url))
    .filter(file => file.endsWith(".sql") && file < "105").sort();
  for (const file of migrations) await admin.query(sql("../migrations/" + file));
  await assert.rejects(
    admin.query(sql("../recovery/105_restore_community_reader.sql")),
    /Unexpected previous community reader/,
  );
  await admin.query("rollback");
  await admin.query(`
    alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v104;
    alter function public.cribwise_community_read_v104(jsonb) set schema kw_community;
    create or replace function kw_community.cribwise_community_read_v104(p_query jsonb)
    returns jsonb language sql stable security definer set search_path=''
    as $$ select '{}'::jsonb $$`);
  await assert.rejects(
    admin.query(sql("../recovery/105_restore_community_reader.sql")),
    /Unexpected previous community reader/,
  );
  await admin.query("rollback");
});
