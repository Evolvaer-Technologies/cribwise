import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { recordOperationalSample } from "../workers/operations.mjs";

export async function operations(t,{admin,actor,first,second,limited,a,b,c,grant,value,denied,alias,scope}) {
  const call=(db,op,args={})=>value(db,"cribwise_operations($1,$2)",[op,args]);
  const ticket="OPS-2218";
  const run=(op,args={})=>call(first,op,{ticket,...args});
  const modules=["moderation","appeals","jobs","retry","providers","ai","billing","entitlements","organisations","partners","privacy"];
  await grant(a,["flags",...modules]);
  await grant(b,["appeals","retry"]);
  await t.test("2215, 2217–18 default off, emergency stop, stale recovery and escalation",async()=>{
    await denied(run("jobs"));
    await denied(call(limited,"flags"));
    await denied(call(limited,"retry",{ticket}));
    await denied(first.query("update cribwise_admin.rollouts set disabled=false"));
    for(const feature of modules) await run("rollout",{feature,percentage:100,revision:1});
    await run("disable",{feature:"jobs"});
    await denied(run("jobs"));
    await assert.rejects(run("rollout",{feature:"jobs",percentage:100,revision:2}),/Refresh/);
    await run("rollout",{feature:"jobs",percentage:100,revision:3});
    assert.ok((await run("flags")).find(x=>x.feature==="jobs" && !x.disabled));
    assert.equal(await value(admin,"count(*)::int from cribwise_admin.events where operation='disable' and actor=$1",[a]),1);
    await denied(call(limited,"jobs"));
    await denied(run("audit"));
  });
  await t.test("2209–10 report scope, independent appeal and contributor-only decisions",async()=>{
    const reporter=await actor(randomUUID());
    await admin.query("insert into kw_community.members(account,moderator) values($1,true) on conflict(account) do update set moderator=true",[a]);
    await denied(value(first,"cribwise_community_read($1)",[{tab:"Reports"}]));
    const write=(db,p)=>value(db,"cribwise_community_write($1)",[p]);
    const id=await write(limited,{op:"create",body:"Example public message"});
    await write(reporter,{op:"report",id,category:"spam",reason:"Reported as spam"});
    const report=(await run("reports",{category:"spam"})).find(x=>x.body==="Example public message");
    assert.ok(report);
    const hide={id:report.id,revision:report.revision,decision:"hide",reason:"Repeated promotion"};
    await assert.rejects(run("moderate",{...hide,revision:99}));
    await run("moderate",hide);
    await assert.rejects(run("moderate",hide));
    const notices=db=>value(db,"cribwise_contributor_notices()");
    assert.equal((await notices(limited))[0].can_appeal,true);
    assert.deepEqual(await notices(reporter),[]);
    const appeal={op:"appeal",reportId:report.id,reason:"Please review this context"};
    await assert.rejects(write(reporter,appeal));
    await assert.rejects(write(first,{op:"restore",id,revision:report.revision+1}),/independent review/);
    await write(limited,appeal);
    await assert.rejects(write(reporter,{op:"report",id,category:"spam",reason:"Replay"}));
    const restore={ticket,id:report.id,revision:report.revision+1,decision:"restore",reason:"Report incorrect"};
    await assert.rejects(run("decide",restore),/Independent/);
    assert.ok((await call(second,"appeals")).some(r=>r.id===report.id));
    await call(second,"decide",restore);
    assert.equal((await notices(limited))[0].appeal,"accepted");
    assert.equal(await value(admin,"state from kw_community.entries where id=$1",[id]),"published");
    await assert.rejects(call(second,"decide",restore));
  });
  await t.test("2211 dead letters, one concurrent retry and no payload or lease disclosure",async()=>{
    const id=await value(admin,"cribwise_jobs.enqueue('refresh_location',$1,$2,gen_random_uuid(),'ops')",[scope,alias]);
    await admin.query("update cribwise_jobs.queue set status='failed',failure_code='timeout' where id=$1",[id]);
    const rows=await run("jobs",{kind:"enrichment",status:"failed"});
    assert.ok(rows.find(row=>row.id===id));
    assert.doesNotMatch(JSON.stringify(rows),/lease_token|account_id|payload/);
    const results=await Promise.allSettled([first,second].map(db=>call(db,"retry",{ticket,id,kind:"enrichment"})));
    assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
    assert.equal(await value(admin,"status from cribwise_jobs.queue where id=$1",[id]),"retry");
    await admin.query("update cribwise_jobs.queue set status='failed' where id=$1",[id]);
    await assert.rejects(run("retry",{id,kind:"enrichment"}),/Retry unavailable/);
  });
  await t.test("2211 extraction consent and sent notification protection",async()=>{
    const entry=await value(admin,"id from kw_community.entries where author=$1 and state='published' limit 1",[c]);
    const id=randomUUID();
    await admin.query(`insert into kw_community.extraction_jobs(id,entry_id,source_revision,source_hash,status,error_code)
      select $1,id,revision,repeat('x',64),'failed','sensitive failure details' from kw_community.entries where id=$2`,[id,entry]);
    await assert.rejects(run("retry",{kind:"extraction",id}),/Source unavailable/);
    await admin.query(`insert into kw_community.processing_permissions(entry_id,account,intelligence_permission,purpose,policy_version)
      values($1,$2,true,'property_intelligence','test')`,[entry,c]);
    assert.doesNotMatch(JSON.stringify(await run("jobs",{kind:"extraction"})),/sensitive failure details/);
    await run("retry",{kind:"extraction",id});
    const delivery=randomUUID();
    await admin.query(`insert into cribwise_monitoring.email_deliveries(id,account_id,bucket_key,scheduled_at,state,sent_at)
      values($1,$2,'ops-test',now(),'sent',now())`,[delivery,c]);
    const notification=(await admin.query(`insert into cribwise_jobs.queue(job_type,notification_delivery_id,processing_version,
      idempotency_key,priority,max_attempts,backoff_seconds,scheduled_at,status)
      values('deliver_notification_email',$1,'notification-email-v1',$1,40,5,30,now(),'failed') returning id`,[delivery])).rows[0].id;
    await assert.rejects(run("retry",{kind:"notification",id:notification}),/Retry unavailable/);
    assert.ok((await run("jobs",{kind:"notification",status:"failed"})).some(x=>x.id===notification));
  });
  await t.test("2212–13 telemetry excludes prompts and duplicate log deliveries",async()=>{
    const time=new Date();
    const sample={id:randomUUID(),time,type:"ai.usage",data:{model:"fixture",latencyMs:230,outcome:"failed",
      inputTokens:45,outputTokens:5,estimatedUsd:0.05,prompt:"do not store"}};
    await denied(recordOperationalSample(first,sample));
    await admin.query("begin");
    try {
      await admin.query("create role kw_ops_test_collector nologin");
      // Inspect the collector's effective grants without changing membership
      // of the managed postgres role. Embedded postgres can also assume it.
      const signature="cribwise_admin.model_sample(uuid,timestamptz,text,text,integer,integer,integer,numeric,text,numeric)";
      await admin.query("grant usage on schema cribwise_admin to kw_ops_test_collector");
      await admin.query(`grant execute on function ${signature} to kw_ops_test_collector`);
      assert.equal(await value(admin,"has_schema_privilege('kw_ops_test_collector','cribwise_admin','USAGE')"),true);
      assert.equal(await value(admin,"has_function_privilege('kw_ops_test_collector',$1,'EXECUTE')",[signature]),true);
      for (const table of ["events","permissions","model_samples","requests","cases"]) {
        assert.equal(await value(admin,"has_table_privilege('kw_ops_test_collector',$1,'SELECT,INSERT,UPDATE,DELETE')",["cribwise_admin."+table]),false);
      }
      if (process.env.KW_SUPABASE_CI !== "1") {
        await admin.query("set local role kw_ops_test_collector");
        await recordOperationalSample(admin,sample);
      }
    } finally { await admin.query("rollback"); }
    assert.equal(await value(admin,"to_regrole('kw_ops_test_collector') is null"),true);
    await recordOperationalSample(admin,sample);
    await recordOperationalSample(admin,sample);
    await recordOperationalSample(admin,{id:randomUUID(),time,type:"ai.evaluation",data:{model:"fixture",suite:"grounding",score:0.8}});
    const stats=await run("ai");
    assert.equal(stats.find(x=>!x.suite).failures,1);
    assert.equal(stats.find(x=>x.suite).evaluation_mean,0.8);
    assert.doesNotMatch(JSON.stringify(stats),/prompt|do not store/);
    await recordOperationalSample(admin,{id:randomUUID(),time,type:"provider.probe",
      data:{provider:"00fixture",schemaFailed:true,available:false,remaining:2,quota:100}});
    const provider=(await run("providers")).find(x=>x.provider==="00fixture");
    assert.equal(provider.schema_failures_24h,1);
    assert.equal(provider.licensed_for_api,false);
    await denied(call(second,"ai"));
  });
  await t.test("2214 ticketed commercial actions exclude payment identifiers",async()=>{
    const id=randomUUID();
    await admin.query("insert into cribwise_commerce.organizations(id,name) values($1,'Operations test')",[id]);
    await denied(call(limited,"suspend_org",{id,ticket}));
    await assert.rejects(call(first,"suspend_org",{id}));
    await run("suspend_org",{id});
    assert.ok((await run("organisations",{id})).disabled_at);
    await assert.rejects(run("suspend_org",{id}));
    const product=randomUUID(), price=randomUUID(), purchase=randomUUID();
    await admin.query(`insert into cribwise_commerce.products(id,product_key,name,description) values($1,'ops_fixture','Fixture','Test billing')`,[product]);
    await admin.query(`insert into cribwise_commerce.prices(id,product_id,provider_price_id,amount_minor,currency,billing_interval,terms_version,terms_text,active)
      values($1,$2,'price_OpsFixture',501,'GBP','month','v1','Fixture',true)`,[price,product]);
    await admin.query(`insert into cribwise_commerce.purchases(id,account_id,price_id,request_key,provider_payment_intent,amount_minor,currency,billing_interval,interval_count,terms_version,terms_accepted_at)
      values($1,$2,$3,gen_random_uuid(),'pi_fixture_private',501,'GBP','month',1,'v1',now())`,[purchase,c,price]);
    const summary=await run("billing",{id:purchase});
    assert.equal(summary.amount_minor,501);
    assert.doesNotMatch(JSON.stringify(summary),/pi_fixture_private|account_id|provider_customer/);
    await denied(call(second,"pause_price",{id:price,ticket}));
    await run("pause_price",{id:price});
    assert.equal((await run("price",{id:price})).active,false);
    const partner=randomUUID();
    await admin.query(`insert into cribwise_partners.partners(id,name,host,status,review_reference,review_expires)
      values($1,'Example','ops.invalid','approved','test',now()+interval '1 day')`,[partner]);
    await run("suspend_partner",{id:partner});
    assert.equal((await run("partners",{id:partner})).status,"suspended");
    const entitlement=(await admin.query(`insert into cribwise_commerce.entitlement_grants(account_id,capability,source,source_reference,reason)
      values($1,'living.plus','promotion','operations-test','Testing') returning id`,[c])).rows[0].id;
    await run("revoke_grant",{id:entitlement});
    assert.ok((await run("entitlements",{id:entitlement})).revoked_at);
  });
  await t.test("2216 private request tracking and cancellation, no forced account deletion",async()=>{
    const requests=(db,kind=null,id=null)=>value(db,"cribwise_privacy_requests($1,$2)",[kind,id]);
    const [item]=await requests(limited,"deletion");
    await assert.rejects(requests(second,null,item.id));
    await run("resolve",{id:item.id,decision:"reviewing"});
    await requests(limited,null,item.id);
    await assert.rejects(run("resolve",{id:item.id,decision:"fulfilled",reason:"Resolved"}));
    assert.equal(await value(admin,"count(*)::int from private.cribwise_account_deletion_requests where account=$1",[c]),0);
    const [exp]=await requests(limited,"export");
    assert.ok((await run("privacy")).find(x=>x.id===exp.id));
    await run("resolve",{id:exp.id,decision:"reviewing"});
    await run("resolve",{id:exp.id,decision:"fulfilled",reason:"Secure delivery confirmed"});
    assert.equal((await requests(limited))[0].state,"fulfilled");
    const log=await value(first,"cribwise_admin_overview('audit')");
    assert.doesNotMatch(JSON.stringify(log),/Repeated promotion|Secure delivery|Example public message|do not store/);
  });
}
