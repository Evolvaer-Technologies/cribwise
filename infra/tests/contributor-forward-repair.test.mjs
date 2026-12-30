import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { database, sql } from "./database.mjs";

test("forward repair reconciles only the inventoried Storage drift", { timeout: 60000 }, async t => {
  const { admin } = await database(t);
  const migrations = readdirSync(new URL("../migrations/", import.meta.url))
    .filter(file => file.endsWith(".sql") && file < "105").sort();
  for (const file of migrations) await admin.query(sql("../migrations/" + file));
  await admin.query(`
    create schema storage;
    create table storage.buckets(
      id text primary key,name text,public boolean,file_size_limit bigint,
      allowed_mime_types text[],versioning_status text default 'DISABLED'
    );
    create table storage.objects(bucket_id text not null,name text not null,owner_id text not null);
    alter table storage.objects enable row level security;
    create policy "community attachment read" on storage.objects
      for select to authenticated using(bucket_id in
        ('community-property-photos','community-supporting-documents')
        and (owner_id=(select auth.uid()::text)
          or exists(select from kw_community.members m
            where m.account=(select auth.uid()) and m.moderator)));
  `);
  await admin.query(sql("../migrations/105_contributor_roles.sql"));
  const before = (await admin.query(sql("../recovery/105_inventory.sql"))).rows[0].inventory;
  assert.equal(before.contributor_bucket_has_objects, false);
  assert.ok(before.routines.some(item => item.name === "cribwise_can_review_contributor_documents"));
  assert.ok(before.routines.some(item => item.name === "cribwise_is_community_moderator"));
  await admin.query(`
    update storage.buckets set versioning_status='DISABLED'
      where id='contributor-verification';
    drop policy "community attachment read" on storage.objects;
    create policy "community attachment read" on storage.objects for select to authenticated
      using(bucket_id in ('community-property-photos','community-supporting-documents')
        and (owner_id=(select auth.uid()::text)
          or exists(select from kw_community.members m
            where m.account=(select auth.uid()) and m.moderator)));
    drop policy "contributor verification read" on storage.objects;
    create policy "contributor verification read" on storage.objects for select to authenticated
      using((bucket_id = 'contributor-verification'::text) AND
        ((owner_id = ( SELECT (auth.uid())::text AS uid)) OR
        ((COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb ->> 'role'::text), ''::text) = 'authenticated'::text)
        AND (COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb ->> 'aal'::text), ''::text) = 'aal2'::text)
        AND (COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb ->> 'is_anonymous'::text), ''::text) = 'false'::text)
        AND (EXISTS ( SELECT FROM jsonb_array_elements(COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb -> 'amr'::text), '[]'::jsonb)) m(value)
          WHERE (((m.value ->> 'method'::text) = 'totp'::text)
            AND ((((m.value ->> 'timestamp'::text))::numeric >= (EXTRACT(epoch FROM clock_timestamp()) - (600)::numeric))
              AND (((m.value ->> 'timestamp'::text))::numeric <= EXTRACT(epoch FROM clock_timestamp()))))))
        AND (EXISTS ( SELECT FROM cribwise_admin.permissions p
          WHERE ((p.account = auth.uid()) AND (p.capability = 'review'::text)
            AND (p.expires_at > clock_timestamp())))))));
    drop function public.cribwise_is_community_moderator();
    drop function public.cribwise_can_review_contributor_documents();
  `);

  const repair = sql("../recovery/105_storage_forward_repair.sql");
  const legacyCommunity = repair.match(/community_policy_old constant text :=\s*\$legacy\$([\s\S]*?)\$legacy\$/)?.[1];
  const policy = (await admin.query(`select regexp_replace(qual,'\\s+',' ','g') as qual
    from pg_policies where schemaname='storage' and policyname='community attachment read'`)).rows[0];
  assert.equal(policy.qual, legacyCommunity);
  assert.deepEqual((await admin.query(`select roles=array['authenticated']::name[] as roles,
      cmd='SELECT' as command,permissive='PERMISSIVE' as permissive,with_check is null as no_check,
      regexp_replace(qual,'\\s+',' ','g')=$1 as exact_qual
    from pg_policies where schemaname='storage' and policyname='community attachment read'`,
    [legacyCommunity])).rows,[{roles:true,command:true,permissive:true,no_check:true,exact_qual:true}]);
  await admin.query(`insert into storage.objects(bucket_id,name,owner_id)
    values('contributor-verification','preserve-me.pdf','account')`);
  await assert.rejects(admin.query(repair), /bucket contains objects/);
  await admin.query("rollback");
  assert.equal((await admin.query("select versioning_status from storage.buckets where id='contributor-verification'"))
    .rows[0].versioning_status, "DISABLED");
  assert.deepEqual((await admin.query(`
    select to_regprocedure('public.cribwise_is_community_moderator()') is not null as moderator,
      to_regprocedure('public.cribwise_can_review_contributor_documents()') is not null as reviewer
  `)).rows, [{ moderator: false, reviewer: false }]);
  await admin.query("delete from storage.objects where bucket_id='contributor-verification'");

  await admin.query(repair);
  assert.equal((await admin.query("select versioning_status from storage.buckets where id='contributor-verification'"))
    .rows[0].versioning_status, "ENABLED");
  const after = (await admin.query(sql("../recovery/105_inventory.sql"))).rows[0].inventory;
  assert.equal(after.contributor_bucket_has_objects, false);
  const policies = await admin.query(`
    select policyname,qual,with_check,permissive,roles,cmd
    from pg_policies where schemaname='storage' and tablename='objects'
      and policyname in ('community attachment read','contributor verification read',
        'contributor verification uploads disabled')
    order by policyname`);
  assert.equal(policies.rows.length, 3);
  assert.match(policies.rows.find(row => row.policyname === "community attachment read").qual,
    /cribwise_is_community_moderator/);
  assert.doesNotMatch(policies.rows.find(row => row.policyname === "community attachment read").qual,
    /kw_community\.members/);
  assert.match(policies.rows.find(row => row.policyname === "contributor verification read").qual,
    /cribwise_can_review_contributor_documents/);
  assert.equal(policies.rows.find(row => row.policyname === "contributor verification uploads disabled").permissive,
    "RESTRICTIVE");
  assert.deepEqual((await admin.query(`
    select has_function_privilege('authenticated','public.cribwise_is_community_moderator()','EXECUTE') as moderator,
      has_function_privilege('authenticated','public.cribwise_can_review_contributor_documents()','EXECUTE') as reviewer,
      has_function_privilege('anon','public.cribwise_is_community_moderator()','EXECUTE') as anon_moderator,
      has_function_privilege('anon','public.cribwise_can_review_contributor_documents()','EXECUTE') as anon_reviewer
  `)).rows, [{ moderator: true, reviewer: true, anon_moderator: false, anon_reviewer: false }]);
  await admin.query(repair);
});
