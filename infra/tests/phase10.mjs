import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { processPulseMediaBatch } from "../workers/pulse-media.mjs";
import { reconcileBackgroundBatch } from "../workers/background-processing.mjs";

// Reuse only the disposable server already checked by database(t).
function localUrl(admin) {
  assert.ok(admin.host.startsWith("/") || admin.host === "127.0.0.1");
  const url = new URL("postgresql://postgres@127.0.0.1/postgres");
  url.password = admin.password;
  url.port = String(admin.port);
  url.searchParams.set("host", admin.host);
  return url.toString();
}

const oak = "10100000-0000-4000-8000-000000000001";
const mill = "10100000-0000-4000-8000-000000000002";
const claim = async (db, type, n) => (await db.query(
  "select * from private.cribwise_outbox_claim(array[$1],$2)", [type,n])).rows;
const settle = async (db, job) => (await db.query(
  "select private.cribwise_outbox_settle($1,$2,'success') result", [job.id,job.lease_token])).rows[0].result;

export async function validatePulse({admin, member, processor, pulseId, publisher, tenant}) {
  await assert.rejects(claim(member,"property_status",1), {code:"42501"});
  await assert.rejects(member.query("select cribwise_operational_readiness()"));
  const processed = await processPulseMediaBatch({
    dbUrl: localUrl(admin), storageUrl: "http://127.0.0.1:1", storageKey: "fixture", limit: 20,
  });
  assert.ok(processed > 0);
  const record = await admin.query(
    "select state from cribwise_property_statuses where id=$1", [pulseId]);
  assert.equal(record.rows[0].state,"published");
  const delivered = await admin.query(
    "select status from private.cribwise_outbox_events where aggregate_id=$1 and event_type='property_status.processing'", [pulseId]);
  assert.deepEqual(delivered.rows,[{status:"succeeded"}]);
  await processor.query("select private.capture_cribwise_operational_snapshot()");
  const feed = async (cursor=null, limit=12, filter="for-you") => (await member.query(
    "select cribwise_pulse_discovery(null,$1,$2,$3,'{}') result",[filter,cursor,limit])).rows[0].result;
  const visible = async () => (await feed()).items.some(x=>x.listingId===oak);
  assert.equal(await visible(),true);
  await member.query("select save_cribwise_library_item('house',$1,'{}',$2)",[oak,randomUUID()]);
  assert.equal((await feed(null,12,"saved")).items[0].listingId,oak);
  await member.query("select remove_cribwise_library_item('house',$1)",[oak]);
  assert.equal((await feed(null,12,"saved")).items.length,0);

  const first=randomUUID(), second=randomUUID();
  const required = value => ({value,priority:"Required"});
  const cases = [
    ["exact monthly penny", "Manchester",61533,{},true],
    ["one penny short","Manchester",61532,{},false],
    ["substring","Chester",70000,{},false],
    ["case folding","manchester",70000,{},true],
    ["alternative","Salford",70000,{},true,["Manchester"]],
    ["bedrooms","Manchester",70000,{bedrooms:required("6")},false],
    ["garden exclusion","Manchester",70000,{garden:required("No")},false],
    ["preferred only","Manchester",70000,{garden:{priority:"Preferred",value:"No"}},true],
    ["unknown parking","Manchester",70000,{parking:required("Yes")},true],
  ];
  const put = (id,primary,rentMinor,requirements,alternatives=[]) => admin.query(
    "insert into cribwise_housing_intents(id,account_id,idempotency_key,state,name,location,budget,requirements) values($1,$2,$3,'active','Synthetic',$4,$5,$6) on conflict(account_id,id) do update set location=excluded.location,budget=excluded.budget,requirements=excluded.requirements",
    [id,tenant,randomUUID(),{primary,alternatives},{limit:"Strict",currency:"GBP",rentMinor},requirements]);
  for (const [label,area,cap,req,expected,alt] of cases) {
    await put(first,area,cap,req,alt);
    assert.equal(await visible(),expected,label);
    if (req.parking) assert.deepEqual((await feed()).items[0].explanation.unknown,["parking"]);
  }
  await put(first,"Manchester",61533,{});
  await admin.query("update cribwise_listings set rent=143 where id=$1",[oak]);
  assert.equal(await visible(),false);
  await admin.query("update cribwise_listings set rent=142,published=false where id=$1",[oak]);
  assert.equal(await visible(),false);
  await admin.query("update cribwise_listings set published=true where id=$1",[oak]);
  await put(second,"Manchester",70000,{garden:{priority:"Preferred",value:"Yes"}},["Salford"]);
  await admin.query("insert into kw_community.listing_contributor_claims(account,listing_id,status,authority_status) values($1,$2,'verified','verified')",[publisher,mill]);
  const other=randomUUID();
  await admin.query("insert into cribwise_property_statuses(id,publisher_account,listing_id,idempotency_key,category,detail,caption,state,published_at,expires_at) values($1,$2,$3,$4,'General update','Demo','Demo','published',now(),now()+interval '1 day')",[other,publisher,mill,randomUUID()]);
  const ranked = await feed(null,1);
  assert.equal(ranked.items[0].listingId,oak);
  assert.equal(ranked.items[0].statuses.length,1);
  assert.equal(ranked.items[0].explanation.intentionId,second);
  assert.equal(ranked.nextCursor,oak);
  assert.equal((await feed(ranked.nextCursor,1)).items[0].listingId,mill);
  await admin.query("update cribwise_property_statuses set moderation='restricted' where id=$1",[other]);
  assert.equal((await feed()).items.length,1);
  await admin.query("update cribwise_property_statuses set moderation='clear',published_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=$1",[other]);
  assert.equal((await feed()).items.length,1);
  const lifecycle = await reconcileBackgroundBatch({dbUrl:localUrl(admin)});
  assert.ok(lifecycle.lifecycle.expiredStatuses >= 1);
  const times=[];
  for(let i=0;i<100;i++){
    const start=performance.now();
    await feed();
    times.push(performance.now()-start);
  }
  times.sort((a,b)=>a-b);
  console.log("Phase10 feed 100 calls p50/p95 ms",times[49],times[94]);
  await admin.query("delete from cribwise_property_statuses where id=$1",[other]);
  await admin.query("delete from kw_community.listing_contributor_claims where account=$1 and listing_id=$2",[publisher,mill]);
  await admin.query("delete from cribwise_housing_intents where account_id=$1 and id in ($2,$3)",[tenant,first,second]);
}

export async function validateQueue(admin,connect) {
  const worker=await connect(), replacement=await connect();
  for(const client of [worker,replacement]) await client.query("set role kw_backend_worker");
  await admin.query(`insert into private.cribwise_outbox_events(aggregate_type,aggregate_id,event_type,payload,idempotency_key,max_attempts)
    select 'push',gen_random_uuid(),'phase10','{}',gen_random_uuid(),2 from generate_series(1,41)`);
  const result = await reconcileBackgroundBatch({dbUrl:localUrl(admin)});
  assert.equal(result.settled,0);
  const [lost]=await claim(worker,"push",1);
  const expire = job => admin.query("update private.cribwise_outbox_events set created_at=now()-interval '1 minute', lease_until=now()-interval '1 second' where id=$1",[job.id]);
  await expire(lost);
  assert.equal(await settle(worker,lost),"lost");
  const [retry]=await claim(replacement,"push",1);
  assert.equal(retry.id,lost.id);
  assert.equal(retry.attempts,2);
  assert.equal(await settle(worker,lost),"lost");
  await expire(retry);
  const start=performance.now();
  const batches=await Promise.all([worker,replacement].map(client=>claim(client,"push",20)));
  assert.equal(new Set(batches.flat().map(j=>j.id)).size,40);
  for(const job of batches.flat()) assert.equal(await settle(replacement,job),"succeeded");
  console.log("Phase10 claim and settle 40 jobs ms",performance.now()-start);
  const states=await admin.query("select status,count(*)::int n from private.cribwise_outbox_events where event_type='phase10' group by status order by status");
  assert.deepEqual(states.rows,[{status:"failed",n:1},{status:"succeeded",n:40}]);
}
