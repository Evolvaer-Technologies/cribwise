import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { database, sql } from "./database.mjs";

test("recovered migration validates its inputs and rolls back atomically on failure", { timeout: 60000 }, async t => {
  const { admin, connect } = await database(t);
  const migrations = readdirSync(new URL("../migrations/", import.meta.url))
    .filter(file => file.endsWith(".sql") && file < "105").sort();
  for (const file of migrations) await admin.query(sql("../migrations/" + file));
  await admin.query(`
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,
      file_size_limit bigint,allowed_mime_types text[],versioning_status text default 'DISABLED');
    create table storage.objects(bucket_id text not null,owner_id text not null);
    alter table storage.objects enable row level security;
    create policy "community attachment read" on storage.objects
      for select to authenticated using(bucket_id in
        ('community-property-photos','community-supporting-documents')
        and (owner_id=(select auth.uid()::text)
          or exists(select from kw_community.members m where m.account=(select auth.uid()) and m.moderator)));
  `);
  const account = randomUUID();
  await admin.query("insert into auth.users(id) values($1)", [account]);
  const owner = await connect();
  await owner.query("set role authenticated");
  await owner.query("select set_config('request.jwt.claim.sub',$1,false)", [account]);
  await owner.query("select set_config('request.jwt.claims',$1,false)", [
    JSON.stringify({ role: "authenticated", sub: account }),
  ]);
  const anon = await connect();
  await anon.query("set role anon");
  await owner.query("select public.cribwise_community_write($1)", [
    { op: "create", body: "Reconciliation fixture", anonymous: true },
  ]);
  const read = async () => (await anon.query("select public.cribwise_community_read('{}') as result")).rows[0].result;
  const before = await read();
  const query = sql("../recovery/105_inventory.sql");
  const inventory = async () => {
    await admin.query("begin read only");
    try { return (await admin.query(query)).rows[0].inventory; }
    finally { await admin.query("rollback"); }
  };
  const fresh = await inventory();
  assert.ok(fresh.routines.some(item => item.schema_name === "public" && item.name === "cribwise_community_read"));
  assert.ok(!fresh.routines.some(item => item.name === "cribwise_community_read_v104"));
  assert.ok(!fresh.relations.some(item => item.name === "contributor_roles"));

  await admin.query(`
    alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v104;
    alter function public.cribwise_community_read_v104(jsonb) set schema kw_community;
    create function public.cribwise_community_read(p_query jsonb) returns jsonb
    language plpgsql stable security definer set search_path='' as $$
    begin return kw_community.cribwise_community_read_v104(p_query); end $$;
    revoke all on function public.cribwise_community_read(jsonb) from public;
    grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated,service_role;
    create function public.cribwise_set_contributor_role(p_role text) returns text
    language plpgsql security definer set search_path='' as $$
    declare
      who uuid := kw_community.viewer();
    begin
      if who is null then raise exception 'Unavailable'; end if;
      if p_role not in ('renter','landlord','agent') then raise exception 'Invalid role'; end if;
      insert into kw_community.contributor_roles(account,role)
        values(who,p_role)
      on conflict(account) do update set role=excluded.role,updated_at=clock_timestamp();
      return p_role;
    end $$;
  `);
  const partial = await inventory();
  assert.ok(partial.routines.some(item => item.schema_name === "kw_community" &&
    item.name === "cribwise_community_read_v104"));
  assert.ok(partial.routines.some(item => item.name === "cribwise_set_contributor_role" &&
    item.arguments === "p_role text"));
  assert.ok(!partial.relations.some(item => item.name === "contributor_roles"));
  assert.ok(partial.routines.some(item => item.name === "process_cribwise_account_deletions"));

  const migration = sql("../migrations/105_contributor_roles.sql");
  await assert.rejects(admin.query(migration.replace(/\ncommit;\s*$/, "\nselect 1/0;\ncommit;")), { code: "22012" });
  await admin.query("rollback");
  assert.deepEqual(await inventory(), partial);
  assert.deepEqual(await read(), before);

  const reader = partial.routines.find(item => item.schema_name === "public" && item.name === "cribwise_community_read").definition;
  await admin.query(`create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
    language plpgsql stable security definer set search_path='' as $$ begin return '{}'::jsonb; end $$`);
  await assert.rejects(admin.query(migration), /Unexpected recovered community reader/);
  await admin.query("rollback");
  await admin.query(reader);
  await admin.query("create table kw_community.contributor_roles(id integer)");
  await assert.rejects(admin.query(migration), /Unexpected contributor tables/);
  await admin.query("rollback");
  await admin.query("drop table kw_community.contributor_roles");

  await admin.query("insert into storage.buckets(id,name,public) values('contributor-verification','existing',true)");
  await assert.rejects(admin.query(migration), /bucket already exists/);
  await admin.query("rollback");
  assert.equal((await admin.query("select name from storage.buckets where id='contributor-verification'")).rows[0].name,"existing");
  assert.deepEqual(await read(), before);
  await admin.query("delete from storage.buckets where id='contributor-verification'");
  await admin.query(`create policy "contributor verification read" on storage.objects for select using (true)`);
  await assert.rejects(admin.query(migration), /storage policy already exists/);
  await admin.query("rollback");
  assert.deepEqual(await read(), before);
  await admin.query(`drop policy "contributor verification read" on storage.objects`);

  await admin.query(migration);
  const complete = await inventory();
  assert.ok(complete.relations.some(item => item.name === "contributor_role_requests" && item.rls));
  assert.ok(complete.columns.some(item => item.relation_name === "contributor_role_requests" && item.name === "requested_role"));
  assert.ok(complete.constraints.some(item => item.relation_name === "contributor_role_requests"));
  assert.ok(complete.indexes.some(item => item.name === "contributor_role_one_pending"));
  assert.ok(complete.triggers.some(item => item.name === "capture_signup_contributor_role"));
  assert.ok(complete.policies.some(item => item.name === "community attachment read"));
  assert.match(complete.policies.find(item => item.name === "community attachment read").qual,
    /cribwise_is_community_moderator/);
  assert.ok(complete.policies.some(item => item.name === "contributor verification uploads disabled"));
  assert.equal(complete.contributor_bucket.versioning_status,"ENABLED");
  assert.ok(complete.routines.some(item => item.schema_name === "public" &&
    item.name === "cribwise_can_review_contributor_documents" && item.security_definer));
  assert.ok(!complete.routines.some(item => item.name === "cribwise_set_contributor_role" && item.arguments === "p_role text"));
  assert.equal((await read()).items[0].body, "Reconciliation fixture");
  assert.equal((await read()).items[0].contributorRole, "renter");
  await assert.rejects(anon.query(`select public.cribwise_community_read('{"tab":"Reports"}')`), { code: "42501" });
});
