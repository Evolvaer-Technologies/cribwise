import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { database, sql } from "./database.mjs";

test("document cleanup queues, leases, finalizes, retries and restricts access", {
  timeout: 60000,
}, async t => {
  assert.ok(!process.env.KW_SUPABASE_CI, "This test creates a mock versioned Storage schema");
  const { admin, connect } = await database(t);
  await admin.query(`
    create schema storage;
    create table storage.buckets(
      id text primary key,name text not null,public boolean not null,
      file_size_limit bigint,allowed_mime_types text[],versioning_status text not null default 'DISABLED'
    );
    create table storage.objects(
      id uuid primary key default gen_random_uuid(),bucket_id text not null,name text not null,
      owner_id text,version text,archived_at timestamptz,is_delete_marker boolean,is_versioned boolean
    );
  `);
  for (const file of readdirSync(new URL("../migrations/", import.meta.url))
    .filter(name => name.endsWith(".sql")).sort())
    await admin.query(sql("../migrations/" + file));

  const value = async (db, expression, args = []) =>
    Object.values((await db.query("select " + expression, args)).rows[0])[0];
  const reviewAccount = randomUUID();
  const contributor = randomUUID();
  const listing = randomUUID();
  const path = `${contributor}/identity.pdf`;
  await admin.query("insert into auth.users(id,email) values($1,'reviewer@example.invalid')", [reviewAccount]);
  await admin.query("insert into auth.users(id,email) values($1,'contributor@example.invalid')", [contributor]);
  await admin.query("insert into cribwise_admin.deployment(environment) values('fixture')");
  await admin.query("insert into cribwise_admin.permissions(account,capability,expires_at) values($1,'review',now()+interval '1 hour')",
    [reviewAccount]);
  await admin.query("insert into kw_community.contributor_roles(account,role,verification_status) values($1,'landlord','pending')",
    [contributor]);
  await admin.query(`
    insert into public.cribwise_listings(id,name,area,rent,bills,deposit,weeks,commute,beds,garden,move,
      source,listing_url,image_url,published)
      values($1,'Cleanup fixture','Manchester',200,20,400,51,'10 min walk',2,false,'Sep 2027',
        'Rightmove','https://example.invalid/listing','https://example.invalid/photo',true);
  `, [listing]);
  await admin.query(`
    insert into kw_community.listing_contributor_claims(
      account,listing_id,status,document_name,document_mime,document_size_bytes,document_object_key
    ) values($1,$2,'pending','identity.pdf','application/pdf',12,$3);
  `, [contributor, listing, path]);
  await admin.query(`
    insert into storage.objects(bucket_id,name,owner_id,version,archived_at,is_delete_marker,is_versioned)
      values('contributor-verification',$1,$2::text,'v1',null,false,true);
  `, [path, contributor]);

  const reviewer = await connect();
  await reviewer.query("set role authenticated");
  await reviewer.query("select set_config('request.jwt.claim.sub',$1,false)", [reviewAccount]);
  await reviewer.query("select set_config('request.jwt.claims',$1,false)", [
    JSON.stringify({
      role: "authenticated",
      sub: reviewAccount,
      is_anonymous: false,
      aal: "aal2",
      amr: [{ method: "totp", timestamp: Math.floor(Date.now() / 1000) }],
    }),
  ]);
  const queued = await value(reviewer,
    "public.cribwise_admin_contributor_verification($1,$2,$3,$4)",
    ["approve", "REV-106", contributor, listing]);
  assert.equal(queued.status, "cleanup_pending");
  assert.equal(queued.cleanupJobId.length, 36);
  await assert.rejects(value(reviewer,
    "public.cribwise_admin_contributor_verification($1,$2,$3,$4)",
    ["reject", "REV-106", contributor, listing]), /Another verification decision is awaiting cleanup/);
  await assert.rejects(admin.query(
    "update kw_community.listing_contributor_claims set status='rejected' where account=$1 and listing_id=$2",
    [contributor, listing]), /Verification decision is awaiting document cleanup/);

  const worker = await connect();
  await worker.query("set role kw_contributor_cleanup_worker");
  const privileges = await value(admin, `
    (select array_agg(p.proname::text order by p.proname)
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='private' and p.proname like '%cribwise_contributor_cleanup%'
        and has_function_privilege('kw_contributor_cleanup_worker',p.oid,'execute'))
  `);
  assert.deepEqual(privileges, [
    "claim_cribwise_contributor_cleanup",
    "fail_cribwise_contributor_cleanup",
    "finalize_cribwise_contributor_cleanup",
  ]);
  assert.equal(await value(admin,
    "has_table_privilege('kw_contributor_cleanup_worker','private.cribwise_contributor_cleanup_jobs','select')"), false);
  assert.equal(await value(admin,
    "has_function_privilege('authenticated','private.claim_cribwise_contributor_cleanup(integer)','execute')"), false);

  const claim = await worker.query("select * from private.claim_cribwise_contributor_cleanup(1)");
  assert.equal(claim.rows.length, 1);
  assert.equal(claim.rows[0].outcome, "claimed");
  assert.equal(claim.rows[0].object_key, path);
  await worker.query("select private.fail_cribwise_contributor_cleanup($1,$2,'storage')",
    [claim.rows[0].job_id, claim.rows[0].lease_token]);
  assert.equal(await value(admin,
    "status from private.cribwise_contributor_cleanup_jobs where id=$1", [claim.rows[0].job_id]), "retry");
  await admin.query("update private.cribwise_contributor_cleanup_jobs set scheduled_at=now() where id=$1",
    [claim.rows[0].job_id]);
  const retry = await worker.query("select * from private.claim_cribwise_contributor_cleanup(1)");
  assert.notEqual(retry.rows[0].lease_token, claim.rows[0].lease_token);
  assert.equal(await value(worker,
    "private.finalize_cribwise_contributor_cleanup($1,$2)",
    [claim.rows[0].job_id, claim.rows[0].lease_token]), "lost");
  await admin.query("delete from storage.objects where bucket_id='contributor-verification' and name=$1", [path]);
  assert.equal(await value(worker,
    "private.finalize_cribwise_contributor_cleanup($1,$2)",
    [retry.rows[0].job_id, retry.rows[0].lease_token]), "completed");
  assert.equal(await value(admin,
    "status from kw_community.listing_contributor_claims where account=$1 and listing_id=$2",
    [contributor, listing]), "verified");
  assert.equal(await value(admin,
    "document_object_key from kw_community.listing_contributor_claims where account=$1 and listing_id=$2",
    [contributor, listing]), null);
  assert.equal(await value(admin,
    "verification_status from kw_community.contributor_roles where account=$1", [contributor]), "verified");

  const deletingAccount = randomUUID();
  const [firstListing, listing2] = [randomUUID(), randomUUID()].sort();
  const path1 = `${deletingAccount}/a.pdf`;
  const path2 = `${deletingAccount}/b.pdf`;
  await admin.query("insert into auth.users(id,email) values($1,'deleting@example.invalid')", [deletingAccount]);
  await admin.query("insert into kw_community.contributor_roles(account,role) values($1,'landlord')", [deletingAccount]);
  await admin.query(`
    insert into public.cribwise_listings(id,name,area,rent,bills,deposit,weeks,commute,beds,garden,move,
      source,listing_url,image_url,published)
      values($1,'Cleanup fixture A','Manchester',200,20,400,51,'10 min walk',2,false,'Sep 2027',
        'Rightmove','https://example.invalid/listing-a','https://example.invalid/photo-a',true),
            ($2,'Cleanup fixture B','Manchester',200,20,400,51,'10 min walk',2,false,'Sep 2027',
        'Rightmove','https://example.invalid/listing-b','https://example.invalid/photo-b',true);
  `, [firstListing, listing2]);
  await admin.query(`
    insert into kw_community.listing_contributor_claims(
      account,listing_id,status,document_object_key
    ) values($1,$2,'pending',$3),($1,$4,'pending',$5);
  `, [deletingAccount, firstListing, path1, listing2, path2]);
  await admin.query(`
    insert into storage.objects(bucket_id,name,owner_id,version,is_delete_marker,is_versioned)
      values('contributor-verification',$1,$3::text,'v2',false,true),
            ('contributor-verification',$2,$3::text,'marker',true,true);
  `, [path1, path2, deletingAccount]);
  await admin.query(`
    insert into private.cribwise_account_deletion_requests(account,requested_at,status)
      values($1,now()-interval '25 hours','requested');
  `, [deletingAccount]);
  assert.deepEqual((await admin.query(`
    select r.status,r.requested_at<=now()-interval '24 hours' as eligible,
      kw_community.contributor_documents_block_deletion(r.account) as blocked
    from private.cribwise_account_deletion_requests r where r.account=$1
  `, [deletingAccount])).rows, [{
    status: "requested", eligible: true, blocked: true,
  }]);
  const firstAccountJob = await worker.query("select * from private.claim_cribwise_contributor_cleanup(1)");
  assert.equal(firstAccountJob.rows[0].kind, "account");
  assert.equal(firstAccountJob.rows[0].object_key, path1);
  await admin.query("delete from storage.objects where bucket_id='contributor-verification' and name=$1", [path1]);
  assert.equal(await value(worker, "private.finalize_cribwise_contributor_cleanup($1,$2)",
    [firstAccountJob.rows[0].job_id, firstAccountJob.rows[0].lease_token]), "more");
  const secondAccountJob = await worker.query("select * from private.claim_cribwise_contributor_cleanup(1)");
  assert.equal(secondAccountJob.rows[0].object_key, path2);
  await admin.query("delete from storage.objects where bucket_id='contributor-verification' and name=$1", [path2]);
  assert.equal(await value(worker, "private.finalize_cribwise_contributor_cleanup($1,$2)",
    [secondAccountJob.rows[0].job_id, secondAccountJob.rows[0].lease_token]), "completed");
  assert.equal(await value(admin, "count(*)::int from auth.users where id=$1", [deletingAccount]), 0);
});
