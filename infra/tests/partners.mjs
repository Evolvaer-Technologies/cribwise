import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { sql } from "./database.mjs";

export async function partnerTests(t, { admin, owner, member, anon, connect }) {
  const scalar = async (actor, expr, args = []) =>
    Object.values((await actor.query("select " + expr, args)).rows[0])[0];
  const [worker, retry] = await Promise.all([connect(), connect()]);
  for (const client of [worker, retry]) await client.query("set role service_role");
  await admin.query(sql("../review/partner-operations.sql"));
  const partner = (await admin.query("execute register_partner('Test Movers','move.example.test')")).rows[0].id;
  const offer = randomUUID();
  const catalogue = (actor = owner, ctx = "housing") => scalar(actor, "list_cribwise_partner_services($1)", [ctx]);
  const makeOffer = (id, category, version, path = "/book") => admin.query(`
    insert into cribwise_partners.offers(id,partner_id,service,title,path,version,contexts,
      starts_at,ends_at,commission_pence,review_reference)
    values($1,$2,$3,'Test move',$4,$5,array['housing','moving'],now()-interval '1 day',
      now()+interval '1 month',1250,'review-1')`,[id,partner,category,path,version]);
  const visit = (consent, disclosure = "affiliate-v1") => scalar(owner,
    "open_cribwise_partner_service($1,'moving',$2,$3)", [offer,disclosure,consent]);
  const permissions = () => scalar(owner,"cribwise_partner_permissions()");
  const referral = async () => {
    const code = new URL(await visit(true)).searchParams.get("kw_ref");
    assert.match(code,/^[a-f0-9]{64}$/);
    return { digest: createHash("sha256").update(code).digest("hex"), id: (await permissions())[0].id };
  };
  const record = (actor, event, order, digest, id = partner) => scalar(actor,
    "record_cribwise_partner_event($1,$2,$3,$4,$5)", [id,event,order,digest ? "conversion" : "reversal",digest]);
  const order = randomUUID();
  let booked;
  await t.test("2001–2005 approved contexts, versioning and disclosure without ranking inputs", async () => {

    await assert.rejects(makeOffer(randomUUID(),"insurance",1), {code:"23514"});
    await assert.rejects(makeOffer(randomUUID(),"cleaning",1), {code:"23514"});
    await assert.rejects(makeOffer(randomUUID(),"storage",1,"//elsewhere.test"), {code:"23514"});
    await makeOffer(randomUUID(),"removals",1);
    await makeOffer(offer,"removals",2);
    assert.deepEqual(await catalogue(),[]);
    await admin.query(`execute approve_partner('${partner}','pilot',now()+interval '1 year')`);
    assert.deepEqual(await catalogue(),[{id:offer,version:2,service:"removals",partner:"Test Movers",
      host:"move.example.test",title:"Test move",disclosure:"affiliate-v1"}]);
    assert.deepEqual(await catalogue(owner,"profile"),[]);
    await assert.rejects(catalogue(anon), {code:"42501"});
    await assert.rejects(admin.query("update cribwise_partners.offers set commission_pence=1"),/new offer version/);
    await assert.rejects(visit(true,"old"),/Disclosure required/);
    for (const table of ["partners","offers","referrals","permissions","ledger","statements","feedback"])
      await assert.rejects(owner.query("select * from cribwise_partners."+table), {code:"42501"});
  });
  await t.test("2006/2011 direct visits, withdrawal, account isolation and expiry", async () => {
    assert.equal(await visit(false),"https://move.example.test/book");
    assert.equal(await scalar(admin,"count(*)::int from cribwise_partners.referrals"),0);
    const opted = await referral();
    assert.equal(await scalar(member,"withdraw_cribwise_partner_consent($1)",[opted.id]),false);
    assert.equal(await scalar(owner,"withdraw_cribwise_partner_consent($1)",[opted.id]),true);
    assert.equal(await record(worker,randomUUID(),order,opted.digest),"rejected");
    const expired = await referral();
    await admin.query("update cribwise_partners.permissions set expires_at=now() where referral_id=$1",[expired.id]);
    assert.equal(await record(worker,randomUUID(),order,expired.digest),"rejected");
    await scalar(worker,"purge_cribwise_partner_data()");
    assert.equal(await scalar(admin,"count(*)::int from cribwise_partners.permissions"),0);
  });
  await t.test("2007–2008 concurrent delivery, order conflicts and fixed commissions", async () => {
    booked = await referral();
    const event = randomUUID();
    await assert.rejects(record(owner,event,order,booked.digest),{code:"42501"});
    assert.equal(await record(worker,event,order,booked.digest,randomUUID()),"rejected");
    const results = await Promise.all([worker,retry].map(db => record(db,event,order,booked.digest)));
    assert.deepEqual(results.sort(),["duplicate","recorded"]);
    assert.equal(await record(worker,randomUUID(),order,booked.digest),"duplicate");
    assert.equal(await record(worker,event,randomUUID(),booked.digest),"conflict");
    assert.equal(await record(worker,randomUUID(),randomUUID(),booked.digest),"conflict");
    assert.equal(await scalar(admin,"sum(amount_pence)::int from cribwise_partners.ledger"),1250);
  });
  await t.test("2009–2012 quality, aggregate suppression, reconciliation and suspension", async () => {
    await scalar(owner,"cribwise_partner_feedback($1,'moving',true,false,4)",[offer]);
    const report = () => admin.query(sql("../review/partner-pilot.sql"));
    const [pilot, discrepancies] = await report();
    const row = pilot.rows.find(x => x.id === offer);
    assert.equal(row.satisfaction,null);
    assert.equal(row.relevant_percent,null);
    assert.equal(Number(row.net_commission_pence),1250);
    assert.equal(discrepancies.rows[0].discrepancy,"missing statement");
    await scalar(owner,"clear_cribwise_partner_feedback()");
    await admin.query(`with people as (insert into auth.users(id) select gen_random_uuid() from generate_series(1,10) returning id)
      insert into cribwise_partners.feedback(offer_id,account_id,relevant,satisfaction,perceived_conflict)
      select $1,id,true,2,true from people`,[offer]);
    assert.equal((await report())[0].rows.find(x => x.id===offer).quality,"review");
    const pending = await referral();
    await admin.query("update cribwise_partners.offers set withdrawn_at=now() where id=$1",[offer]);
    assert.deepEqual(await catalogue(),[]);
    await assert.rejects(visit(true),/Offer unavailable/);
    assert.equal(await record(worker,randomUUID(),randomUUID(),pending.digest),"rejected");
    await admin.query(`execute publish_service('${partner}','removals',3,'New move','/book',
      array['housing'],now(),now()+interval '1 day',100,'new-review')`);
    assert.equal((await catalogue()).length,1);
    await admin.query(`execute suspend_partner('${partner}')`);
    assert.deepEqual(await catalogue(),[]);
    await scalar(owner,"withdraw_cribwise_partner_consent($1)",[booked.id]);
    assert.equal(await record(worker,randomUUID(),order,null),"recorded");
    assert.equal(await record(retry,randomUUID(),order,null),"duplicate");
    assert.equal(await scalar(admin,"sum(amount_pence)::int from cribwise_partners.ledger"),0);
    await admin.query(`execute import_commission('${partner}','${order}',0,now())`);
    await admin.query(`execute import_commission('${partner}','${order}',100,now()-interval '1 day')`);
    assert.equal((await report())[1].rowCount,0);
  });
}
