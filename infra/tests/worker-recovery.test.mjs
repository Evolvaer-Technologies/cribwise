import assert from "node:assert/strict";
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import {readdirSync} from "node:fs";
import {database,sql} from "./database.mjs";
import {claimCommunityExtractions as claim,settleCommunityExtraction as settle,runCommunityExtractionBatch as run} from "../workers/community-extraction.mjs";

test("durable extraction recovery in disposable PostgreSQL",async t=>{
  assert.ok(!process.env.KW_SUPABASE_CI);
  const {admin,connect}=await database(t);
  for(const file of readdirSync(new URL("../migrations/",import.meta.url)).filter(x=>x.endsWith(".sql")).sort())
    await admin.query(sql("../migrations/"+file));
  await t.test("operator provisioning separates RPC and worker roles",async()=>{
    await admin.query("create role authenticator nologin");
    await admin.query(sql("../review/production-roles.sql"));
    await admin.query(sql("../review/mobile-push-role.sql"));
    await admin.query(sql("../review/mobile-store-role.sql"));
    const grants={
      kw_store_rpc:["verify_cribwise_store_access"],kw_push_worker:["mobile_push_targets"],
      kw_payment_rpc:["apply_cribwise_payment_webhook"],kw_partner_rpc:["record_cribwise_partner_event"],
      kw_api_rpc:["admit_cribwise_sandbox","begin_cribwise_api_request","begin_cribwise_product_request",
        "finish_cribwise_api_request","record_cribwise_api_health"],
      kw_deletion_worker:["process_cribwise_account_deletions"],
      kw_contributor_cleanup_worker:[
        "claim_cribwise_contributor_cleanup","fail_cribwise_contributor_cleanup",
        "finalize_cribwise_contributor_cleanup",
      ],
      kw_enrichment_worker:["claim","settle"],kw_extraction_worker:["claim_extractions","settle_extraction"],
    };
    for(const [role,expected] of Object.entries(grants)){
      const result=await admin.query(`select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname in ('public','private','kw_community','cribwise_jobs') and
          has_schema_privilege($1::name,n.oid,'usage') and has_function_privilege($1::name,p.oid,'execute')
          and (proname like '%cribwise%' or proname in ('mobile_push_targets','claim','settle','claim_extractions','settle_extraction'))`,[role]);
      assert.deepEqual(result.rows.map(x=>x.proname).sort(),expected.sort());
      const privileges=await admin.query("select has_table_privilege($1::name,'auth.users','select') as readable",[role]);
      assert.equal(privileges.rows[0].readable,false);
    }
  });
  const who=randomUUID();
  await admin.query("insert into auth.users(id) values($1)",[who]);
  await admin.query("insert into kw_community.members(account) values($1)",[who]);
  async function enqueue() {
    const entry=randomUUID();
    await admin.query("insert into kw_community.entries(id,author,anonymous,category,body,state) values($1,$2,true,'General','synthetic','published')",[entry,who]);
    await admin.query("insert into kw_community.processing_permissions(entry_id,account,intelligence_permission,purpose,policy_version) values($1,$2,true,'property_intelligence','test')",[entry,who]);
    const queue=async()=>(await admin.query("select kw_community.queue_knowledge_extraction($1) id",[entry])).rows[0].id;
    const id=await queue();
    assert.equal(await queue(),id);
    return id;
  }
  const expire=id=>admin.query("update kw_community.extraction_jobs set lease_until=now()-interval '1 minute' where id=$1",[id]);
  const ready=id=>admin.query("update kw_community.extraction_jobs set scheduled_at=now()-interval '1 minute' where id=$1",[id]);
  const read=async id=>(await admin.query("select * from kw_community.extraction_jobs where id=$1",[id])).rows[0];
  await t.test("disconnect, reclaim, stale lease fencing and retry ceiling",async()=>{
    const id=await enqueue();
    await admin.query("update kw_community.extraction_jobs set max_attempts=2 where id=$1",[id]);
    const worker=await connect();
    const [initial]=await claim(worker);
    await worker.end();
    const restarted=await connect();
    assert.deepEqual(await claim(restarted),[]);
    await expire(id);
    assert.deepEqual(await claim(restarted),[]);
    assert.equal((await read(id)).status,"retry");
    await ready(id);
    const [next]=await claim(restarted);
    assert.equal(initial.id,next.id);
    assert.notEqual(initial.lease_token,next.lease_token);
    assert.equal(await settle(restarted,initial,"success",{candidates:[]}),"lost");
    await expire(id);
    assert.deepEqual(await claim(restarted),[]);
    assert.equal((await read(id)).status,"failed");
    await ready(id);
    assert.deepEqual(await claim(restarted),[]);
  });
  await t.test("independent workers share four slots, cancellation clears in-flight leases",async()=>{
    for(let n=0;n<6;n++) await enqueue();
    const peer=await connect();
    const rows=(await Promise.all([claim(admin,3),claim(peer,3)])).flat();
    assert.equal(new Set(rows.map(r=>r.id)).size,4);
    assert.equal(rows.length,4);
    await admin.query("update kw_community.processing_permissions set withdrawn_at=now() where entry_id=$1",[rows[0].entry_id]);
    await admin.query("select kw_community.queue_knowledge_extraction($1)",[rows[0].entry_id]);
    assert.equal(await settle(peer,rows[0],"success",{candidates:[]}),"lost");
    assert.equal((await read(rows[0].id)).status,"cancelled");
    for(const row of rows.slice(1)) assert.equal(await settle(peer,row,"success",{candidates:[]}),"succeeded");
    assert.deepEqual(await run(admin,async()=>({candidates:[]}),{limit:4}),["succeeded","succeeded"]);
  });
  await t.test("deadline survives uncooperative handler and errors are sanitised",async()=>{
    const id=await enqueue();
    assert.deepEqual(await run(admin,()=>new Promise(()=>{}),{timeoutMs:100}),["retry"]);
    assert.equal((await read(id)).error_code,"timeout");
    await ready(id);
    assert.deepEqual(await run(admin,async()=>{throw Object.assign(Error("private provider response"),{permanent:true});}),["failed"]);
    assert.equal((await read(id)).error_code,"permanent");
  });
});
