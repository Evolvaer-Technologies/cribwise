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
  await t.test("contributor verification is reviewed and controls only verified house badges",async()=>{
    const listing=await create(`cribwise_listings(name,area,rent,bills,deposit,weeks,commute,beds,garden,move,source,listing_url,image_url,published)
      values('Verified test home','Manchester',200,20,400,51,'10 min walk',2,false,'Sep 2027','Rightmove','https://example.com/listing','https://example.com/photo',true)`);
    await assert.rejects(value(limited,"cribwise_set_contributor_role($1,$2)",["landlord",a]),/Account changed/);
    assert.equal(await value(admin,"count(*)::int from kw_community.contributor_roles where account=$1",[c]),0);
    await value(limited,"cribwise_set_contributor_role($1,$2)",["landlord",c]);
    await assert.rejects(value(limited,"cribwise_request_contributor_verification($1,$2,$3,$4,$5)",[
      listing,"https://example.com/evidence","Example Lettings","REG-123",
      {bucket:"contributor-verification",name:"registry.pdf",mimeType:"application/pdf",sizeBytes:1024,objectKey:"contributor-verification/private.pdf"},
    ]),/Verification document uploads are not available/);
    await value(limited,"cribwise_request_contributor_verification($1,$2,$3,$4,$5)",[
      listing,"https://example.com/evidence","Example Lettings","REG-123",
      null,
    ]);
    await denied(value(second,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["queue",null,null,null]));
    const queue=await value(limited,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["queue",null,null,null]);
    assert.ok(queue.some(row=>row.listingId===listing && row.status==="pending"));
    await admin.query("update kw_community.listing_contributor_claims set document_object_key='legacy.pdf' where account=$1 and listing_id=$2",[c,listing]);
    const cleanup=await value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["approve","REV-121",c,listing]);
    assert.equal(cleanup.status,"cleanup_pending");
    await assert.rejects(value(limited,"cribwise_request_contributor_verification($1,$2,$3,$4,$5)",[
      listing,"https://example.com/evidence",null,null,null,
    ]),/Verification document cleanup required/);
    await assert.rejects(admin.query("delete from auth.users where id=$1",[c]),/Verification document cleanup required/);
    await assert.rejects(admin.query("delete from public.cribwise_listings where id=$1",[listing]),/Verification document cleanup required before claim deletion/);
    await assert.rejects(admin.query("delete from kw_community.listing_contributor_claims where account=$1 and listing_id=$2",[c,listing]),/Verification document cleanup required before claim deletion/);
    await assert.rejects(admin.query("update kw_community.listing_contributor_claims set document_object_key=null where account=$1 and listing_id=$2",[c,listing]),/Verification document cleanup required before changing its reference/);
    await assert.rejects(admin.query("update kw_community.listing_contributor_claims set account=$1 where account=$2 and listing_id=$3",[a,c,listing]),/Verification document cleanup required before changing its reference/);
    await assert.rejects(admin.query("update kw_community.listing_contributor_claims set document_name='changed' where account=$1 and listing_id=$2",[c,listing]),/Verification document cleanup required before changing its reference/);
    await admin.query("update kw_community.listing_contributor_claims set updated_at=clock_timestamp() where account=$1 and listing_id=$2",[c,listing]);
    await admin.query(`update private.cribwise_contributor_cleanup_jobs
      set status='cancelled',lease_token=null,lease_until=null,completed_at=clock_timestamp()
      where id=$1`,[cleanup.cleanupJobId]);
    await admin.query("alter table kw_community.listing_contributor_claims disable trigger guard_contributor_document_reference");
    await admin.query("update kw_community.listing_contributor_claims set document_object_key=null where account=$1 and listing_id=$2",[c,listing]);
    await admin.query("alter table kw_community.listing_contributor_claims enable trigger guard_contributor_document_reference");
    await assert.rejects(value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["verify_authority","REV-122",c,listing]),/Verified contributor identity required/);
    await value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["approve","REV-123",c,listing]);
    assert.ok(!(await value(anon,"cribwise_verified_listing_ids()")).includes(listing));
    await denied(value(second,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["verify_authority","REV-123",c,listing]));
    await value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["verify_authority","REV-123",c,listing]);
    assert.ok((await value(anon,"cribwise_verified_listing_ids()")).includes(listing));
    await assert.rejects(value(limited,"cribwise_set_contributor_role($1,$2)",["agent",c]),/Role changes require staff review/);
    await value(limited,"cribwise_set_contributor_role($1,$2)",["landlord",c]);
    assert.ok((await value(anon,"cribwise_verified_listing_ids()")).includes(listing));
    await value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["revoke_authority","REV-124",c,listing]);
    assert.ok(!(await value(anon,"cribwise_verified_listing_ids()")).includes(listing));
    await value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["verify_authority","REV-124",c,listing]);
    await value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["revoke","REV-124",c,listing]);
    assert.ok(!(await value(anon,"cribwise_verified_listing_ids()")).includes(listing));
    await value(limited,"cribwise_request_contributor_verification($1,$2,$3,$4,$5)",[
      listing,"https://example.com/evidence","Example Lettings","REG-123",null,
    ]);
    await value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["reject","REV-125",c,listing]);
    assert.equal((await value(admin,"verification_status from kw_community.contributor_roles where account=$1",[c])),"rejected");
    await admin.query("delete from public.cribwise_listings where id=$1",[listing]);
    assert.equal(await value(admin,"count(*)::int from kw_community.listing_contributor_claims where account=$1 and listing_id=$2",[c,listing]),0);
  });
  await t.test("role requests require independent review and reset verification on approval",async()=>{
    const listing=await create(`cribwise_listings(name,area,rent,bills,deposit,weeks,commute,beds,garden,move,source,listing_url,image_url,published)
      values('Role test home','Manchester',200,20,400,51,'10 min walk',2,false,'Sep 2027','Rightmove','https://example.com/listing','https://example.com/photo',true)`);
    await value(limited,"cribwise_request_contributor_verification($1,$2,$3,$4,$5)",[listing,"https://example.com/evidence",null,null,null]);
    await value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["approve","REV-130",c,listing]);
    await value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["verify_authority","REV-131",c,listing]);
    const post=await value(limited,"cribwise_community_write($1)",[{op:"create",body:"Role request test",anonymous:true}]);
    const postRole=async()=>((await value(anon,"cribwise_community_read($1)",[{}])).items.find(item=>item.id===post));
    assert.equal((await postRole()).contributorRole,"landlord");
    const request="cribwise_request_contributor_role($1,$2,$3)";
    const decide="cribwise_admin_contributor_role($1,$2,$3,$4)";
    await denied(value(anon,request,["agent",c,"landlord"]));
    await assert.rejects(value(limited,request,["agent",a,"landlord"]),/Account changed/);
    await assert.rejects(value(limited,request,["agent",c,"renter"]),/Role changed/);
    await assert.rejects(value(limited,request,["landlord",c,"landlord"]),/unchanged/);
    const profile=await value(limited,request,["agent",c,"landlord"]);
    assert.equal(profile.roleRequest.status,"pending");
    assert.equal((await value(second,"cribwise_contributor_profile()")).roleRequest,null);
    await assert.rejects(value(limited,request,["renter",c,"landlord"]),/already pending/);
    await denied(value(second,decide,["queue",null,null,0]));
    const queue=await value(first,decide,["queue",null,null,0]);
    const pending=queue.find(item=>item.account===c);
    assert.equal(pending.currentRole,"landlord");
    assert.equal(pending.requestedRole,"agent");
    await assert.rejects(value(limited,decide,["approve","REV-132",pending.requestId,0]),/own request/);
    await value(first,decide,["reject","REV-132",pending.requestId,0]);
    assert.equal((await value(limited,"cribwise_contributor_profile()")).role,"landlord");
    assert.ok((await value(anon,"cribwise_verified_listing_ids()")).includes(listing));
    await assert.rejects(value(first,decide,["approve","REV-133",pending.requestId,0]),/changed/);
    await value(limited,request,["agent",c,"landlord"]);
    const next=(await value(first,decide,["queue",null,null,0])).find(item=>item.account===c);
    await grant(b,["review"]);
    try {
      const outcomes=await Promise.allSettled([first,second].map(db=>value(db,decide,["approve","REV-134",next.requestId,0])));
      assert.equal(outcomes.filter(result=>result.status==="fulfilled").length,1);
      assert.equal(outcomes.filter(result=>result.status==="rejected").length,1);
    } finally {
      await admin.query("delete from cribwise_admin.permissions where account=$1 and capability='review'",[b]);
    }
    const changed=await value(limited,"cribwise_contributor_profile()");
    assert.equal(changed.role,"agent");
    assert.equal(changed.verificationStatus,"unverified");
    assert.equal(changed.roleRequest.status,"approved");
    assert.ok(!(await value(anon,"cribwise_verified_listing_ids()")).includes(listing));
    const claim=(await admin.query("select status,authority_status from kw_community.listing_contributor_claims where account=$1 and listing_id=$2",[c,listing])).rows[0];
    assert.deepEqual(claim,{status:"revoked",authority_status:"unverified"});
    assert.equal((await postRole()).contributorRole,"agent");
    await assert.rejects(value(first,"cribwise_admin_contributor_verification($1,$2,$3,$4)",["verify_authority","REV-135",c,listing]),/Verified contributor identity required/);
    assert.equal(await value(admin,"count(*)::int from cribwise_admin.events where operation='contributor_role.approve' and reference=$1",[next.requestId]),1);
    await value(limited,request,["renter",c,"agent"]);
    const downgrade=(await value(first,decide,["queue",null,null,0])).find(item=>item.account===c);
    const [decision,verification]=await Promise.allSettled([
      value(first,decide,["approve","REV-136",downgrade.requestId,0]),
      value(limited,"cribwise_request_contributor_verification($1,$2,$3,$4,$5)",[listing,"https://example.com/evidence",null,null,null]),
    ]);
    assert.equal(decision.status,"fulfilled");
    if (verification.status==="rejected") assert.match(verification.reason.message,/Landlord or agent role required/);
    const final=await value(limited,"cribwise_contributor_profile()");
    assert.equal(final.role,"renter");
    assert.equal(final.verificationStatus,"unverified");
    assert.deepEqual((await admin.query("select status,authority_status from kw_community.listing_contributor_claims where account=$1 and listing_id=$2",[c,listing])).rows[0],
      {status:"revoked",authority_status:"unverified"});
    assert.equal((await postRole()).contributorRole,"renter");
    await admin.query("delete from public.cribwise_listings where id=$1",[listing]);
  });
  await t.test("Supabase Storage policy permits only the owner and an authorized recent reviewer",async t=>{
    const storage=await admin.query("select to_regclass('storage.objects') is not null as present");
    if(!storage.rows[0].present) return t.skip("Supabase Storage isn't part of embedded PostgreSQL fixtures");
    const owned=randomUUID()+".pdf", other=randomUUID()+".pdf";
    await admin.query("insert into storage.objects(bucket_id,name,owner_id) values"+
      "('contributor-verification',$1,$2),('contributor-verification',$3,$4)",[owned,b,other,a]);
    assert.deepEqual(await value(second,
      "array_agg(name order by name) from storage.objects where bucket_id='contributor-verification' and name=any($1::text[])",[[owned,other]]),[owned]);
    assert.deepEqual((await value(first,
      "array_agg(name order by name) from storage.objects where bucket_id='contributor-verification' and name=any($1::text[])",[[owned,other]])).sort(),[owned,other].sort());
    await denied(second.query("insert into storage.objects(bucket_id,name,owner_id) values('contributor-verification',$1,$2)",
      [randomUUID()+".pdf",b]));
    assert.equal(await value(second,"public.cribwise_can_review_contributor_documents()"),false);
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
