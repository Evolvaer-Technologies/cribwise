import { growthTests } from "./growth.mjs";
import { operations } from "./operations.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function administration(t,{admin,actor,anon}) {
  const [a,b,c] = [randomUUID(),randomUUID(),randomUUID()];
  const first=await actor(a), second=await actor(b), limited=await actor(c);
  const value=async(db,expr,args=[])=>Object.values((await db.query("select "+expr,args)).rows[0])[0];
  const create=async(sql,args=[])=>(await admin.query("insert into "+sql+" returning id",args)).rows[0].id;
  const claims=(client,sub,extra={})=>client.query("select set_config('request.jwt.claims',$1,false)",[
    JSON.stringify({role:"authenticated",sub,is_anonymous:false,aal:"aal2",amr:[{method:"totp",timestamp:Math.floor(Date.now()/1000)}],
      user_metadata:{admin:true,permissions:["merge","support","audit"]},...extra})]);
  const overview="cribwise_admin_overview('dashboard')";
  const denied=promise=>assert.rejects(promise,{code:"42501"});
  const grant=(id,permissions)=>admin.query(`insert into cribwise_admin.permissions(account,capability,expires_at)
    select $1,cap,now()+interval '1 hour' from unnest($2::text[]) cap`,[id,permissions]);
  await t.test("2201–02 closed deployment, spoofed metadata, stale MFA and granular grants",async()=>{
    await grant(a,["dashboard","catalogue","support","review","merge","reverse","evidence","correct","expire","dispute","reprocess","audit"]);
    await grant(b,["merge","correct"]);
    await claims(first,a);
    await denied(value(first,overview));
    await admin.query("insert into cribwise_admin.deployment(environment) values('fixture')");
    await claims(limited,c);
    await denied(value(limited,overview));
    await denied(value(anon,overview));
    await denied(limited.query("insert into cribwise_admin.permissions values ($1,'merge',now())",[c]));
    await grant(c,["review"]);
    await denied(value(limited,"cribwise_admin_overview('audit')"));
    for(const extra of [{aal:"aal1"},{amr:[]},{amr:[{method:"totp",timestamp:10}]},{is_anonymous:true}]) {
      await claims(first,a,extra);
      await denied(value(first,overview));
    }
    await claims(first,a);
    await claims(second,b);
    assert.deepEqual((await value(limited,"cribwise_admin_overview('session')")).data,["review"]);
  });
  const scope=await create("cribwise_property_scopes(visibility) values('public')");
  const restricted=await create("cribwise_property_scopes(visibility,owner_id) values('private',$1)",[c]);
  const building=id=>create("cribwise_properties(scope_id,level) values($1,'building')",[id]);
  const alias=await building(scope), canonical=await building(scope), hidden=await building(restricted);
  const source=await create(`cribwise_evidence_sources(scope_id,visibility,source_type,source_reference,origin)
    values($1,'public','official','sensitive-url','official_source')`,[scope]);
  const evidence=await create(`cribwise_evidence_records(scope_id,property_id,source_id,claim_key,original,normalised,retrieved_at,processing_version)
    values($1,$2,$3,'area','{"private":"secret"}','{"status":"known","value":20}',now(),'test')`,[scope,alias,source]);
  await t.test("2203–04 labelled metrics and ticket-bound lifecycle support",async()=>{
    const {environment,data}=await value(first,overview);
    assert.equal(environment,"fixture");
    assert.equal(data.database,"reachable");
    assert.ok(data.accounts>=3);
    const support="cribwise_admin_support($1,'CASE-123',$2)";
    await denied(value(limited,support,[c,"open"]));
    assert.deepEqual(await value(first,support,[c,"open"]),{case:"open",deletion:"none"});
    assert.deepEqual(await value(first,support,[b,"inspect"]),{case:"unavailable"});
    assert.equal((await value(first,support,[c,"escalate"])).case,"escalated");
    assert.equal((await value(first,support,[c,"resolve"])).case,"resolved");
    await assert.rejects(value(first,"cribwise_admin_support($1,'free text','open')",[c]));
  });
  await t.test("2205 public records only, bounded provenance",async()=>{
    const search="cribwise_admin_search($1,$2)";
    assert.deepEqual(await value(first,search,["properties",hidden]),[]);
    assert.equal((await value(first,search,["properties",alias]))[0].id,alias);
    const rows=await value(first,search,["evidence",evidence]);
    assert.equal(rows[0].source_id,source);
    assert.doesNotMatch(JSON.stringify(rows),/secret|sensitive-url/);
    await denied(value(limited,search,["evidence",evidence]));
    const unit=await create("cribwise_properties(scope_id,level,parent_id,parent_level) values($1,'dwelling',$2,'building')",[scope,alias]);
    const offer=await create(`cribwise_rental_offers(scope_id,visibility,property_id,price_status,source)
      values($1,'public',$2,'unknown','advertised')`,[scope,unit]);
    assert.equal((await value(first,search,["units",unit]))[0].parent_id,alias);
    assert.equal((await value(first,search,["offers",offer]))[0].property_id,unit);
  });
  const queue="cribwise_admin_match('ambiguous','OPS-12',null,$1,$2,$3,1)";
  const transition="cribwise_admin_match($1,'OPS-13',$2)";
  await t.test("2206–07 two simultaneous decisions, pinned history and reversal",async()=>{
    await assert.rejects(value(first,queue,[alias,hidden,evidence]),/unavailable/);
    const prior=await value(limited,queue,[alias,canonical,evidence]);
    assert.ok((await value(limited,"cribwise_admin_matches('queue')")).some(r=>r.request_id===prior));
    await denied(value(limited,transition,["merge",prior]));
    const results=await Promise.allSettled([first,second].map(db=>value(db,transition,["merge",prior])));
    assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    const merged=results.find(r=>r.status==="fulfilled").value;
    const resolve=()=>value(admin,"count(*)::int from private.cribwise_property_aliases where alias_id=$1",[alias]);
    assert.equal(await resolve(),1);
    await denied(value(second,transition,["reverse",merged]));
    await value(first,transition,["reverse",merged]);
    assert.equal(await resolve(),0);
    assert.equal(await value(admin,"count(*)::int from private.cribwise_merge_history where alias_id=$1",[alias]),3);
    assert.equal(await value(admin,"property_id from cribwise_evidence_records where id=$1",[evidence]),alias);
    assert.equal(await value(admin,"count(*)::int from cribwise_admin.events where reference=$1 and operation='match.merge'",[merged]),1);
  });
  await t.test("2208 revision races, dispute, expiry and idempotent reprocessing",async()=>{
    const change="cribwise_admin_evidence($1,'OPS-14',$2,$3,'25')";
    await admin.query("insert into private.cribwise_passport_releases(evidence_id,revision) values($1,1)",[evidence]);
    const results=await Promise.allSettled([first,second].map(db=>value(db,change,["correct",evidence,1])));
    assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    assert.equal(await value(admin,"count(*)::int from private.cribwise_passport_releases where evidence_id=$1",[evidence]),0);
    assert.equal(await value(admin,"normalised->'value' from cribwise_evidence_records where id=$1 and revision=1",[evidence]),20);
    assert.equal(await value(admin,"normalised->'value' from cribwise_evidence_records where id=$1 and revision=2",[evidence]),25);
    await value(first,change,["dispute",evidence,2]);
    await value(first,change,["expire",evidence,3]);
    assert.equal(await value(admin,"valid_until<=now() from cribwise_evidence_records where id=$1 and revision=4",[evidence]),true);
    const reprocess=()=>value(first,change,["reprocess",evidence,4]);
    const job=await reprocess();
    assert.ok(job.job);
    assert.deepEqual(await reprocess(),job);
  });
  await operations(t,{admin,actor,first,second,limited,a,b,c,grant,value,denied,alias,scope});
  await growthTests(t,{admin,anon,first,second,limited,a,b,c,grant,value,denied});
  await t.test("audit integrity, transactional rollback and immediate revocation",async()=>{
    await denied(first.query("delete from cribwise_admin.events"));
    await assert.rejects(admin.query("update cribwise_admin.events set ticket=null"),/Immutable/);
    const log=await value(first,"cribwise_admin_overview('audit')");
    assert.ok(log.data.some(x=>x.operation==="match.reverse" && x.actor===a));
    assert.doesNotMatch(JSON.stringify(log),/secret|sensitive-url/);
    await first.query("begin");
    await value(first,"cribwise_admin_support($1,'CASE-456','open')",[a]);
    await first.query("rollback");
    for(const table of ["events","cases"])
      assert.equal(await value(admin,"count(*)::int from cribwise_admin."+table+" where ticket='CASE-456'"),0);
    await admin.query("delete from cribwise_admin.permissions where account=$1",[a]);
    await denied(value(first,overview));
    await admin.query("delete from cribwise_admin.deployment");
  });
}
