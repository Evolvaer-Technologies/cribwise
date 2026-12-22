import { sql } from "./database.mjs";
import assert from "node:assert/strict";

export async function relocationTests(t, { admin, owner, member, outsider, racer, a, b, c }) {
  const value = async (actor, sql, args = []) =>
    Object.values((await actor.query("select " + sql, args)).rows[0])[0];
  const [plan] = await value(member, "my_cribwise_relocations()");
  const org = plan.organizationId;
  const id = plan.id;
  const dashboard = "cribwise_relocation_dashboard($1)";
  const report = "cribwise_relocation_report($1)";
  const milestone = "cribwise_progress($1,$2)";
  const setStatus = "set_cribwise_relocation_programme_status($1,$2)";
  const role = "set_cribwise_business_member($1,$2,$3,$4)";
  const sponsor = "sponsor_cribwise_business_entitlement($1,$2,$3,$4,'Sponsored relocation support',now(),null,100,'month')";
  const cap = "premium.assistant";
  await t.test("1809–1811 only active participants can resolve linked overnight shifts", async () => {
    const other = await value(racer, "register_cribwise_business('Other','other-employer','admin@example.test')");
    await assert.rejects(value(owner, dashboard, [other]), /unavailable/);
    await assert.rejects(value(racer, dashboard, [org]), /unavailable/);
    assert.equal(plan.shifts.length, 1);
    await value(owner, setStatus, [id, "open"]);
    const site = await value(owner,
      "create_cribwise_business_workplace($1,'Night office','Test Street',null,'GB','Europe/London')", [org]);
    await value(owner, "associate_cribwise_programme_workplace($1,$2)", [id, site]);
    const shift = await value(owner,
      "create_cribwise_business_shift($1,'Night','[1,2,3,4,5,6,7]','22:00','06:00','UTC')", [site]);
    const occurrence = "cribwise_shift_occurrence($1,$2,current_date+2)";
    const route = await value(member, occurrence, [id, shift]);
    assert.equal(route.countryCode, "GB");
    assert.equal(Date.parse(route.leaveAfter) - Date.parse(route.arriveBy), 8 * 3600000);
    assert.equal((await value(member, "my_cribwise_relocations()"))[0].shifts.length, 2);
    await assert.rejects(value(owner, occurrence, [id, shift]), /Shift unavailable/);
    await assert.rejects(value(racer, occurrence, [id, shift]), /Shift unavailable/);
  });
  await t.test("1812–1814 voluntary stages are withdrawable and absent from exports", async () => {
    assert.deepEqual((await value(owner, dashboard, [org]))[0].shared, []);
    await assert.rejects(value(member, milestone, [id, "private note"]));
    await value(member, milestone, [id, "secured"]);
    assert.deepEqual((await value(outsider, dashboard, [org]))[0].shared, [{ account: b, stage: "secured" }]);
    const snapshot = await value(owner, report, [id]);
    assert.deepEqual(Object.keys(snapshot).sort(), ["activeWorkplaces", "pilot", "programme", "status"]);
    assert.equal(snapshot.pilot, null);
    await value(member, milestone, [id, "withdraw"]);
    assert.deepEqual((await value(owner, dashboard, [org]))[0].shared, []);
    await assert.rejects(value(member, dashboard, [org]), /unavailable/);
    await assert.rejects(value(racer, report, [id]), /unavailable/);
  });
  await t.test("1815 duplicate allocations, exhausted funds and refunds", async () => {
    const original = await value(owner, sponsor, [org, b, cap, "northstar-participant"]);
    await assert.rejects(value(owner, sponsor, [org, b, cap, "second"]), /Paid relocation required/);
    await assert.rejects(value(owner, sponsor, [org, b, "other.product", "other"]), /Invalid sponsored/);
    const reserve = "reserve_cribwise_usage($1,gen_random_uuid(),$2,$3)";
    await assert.rejects(value(member, reserve, [cap, 1, org]), /allowance exceeded/);
    const reservation = await value(member, reserve, [cap, 100, null]);
    await assert.rejects(value(member, reserve, [cap, 1, null]), /allowance exceeded/);
    await value(member, "finish_cribwise_usage($1,false)", [reservation.reservationId]);
    await admin.query("update cribwise_commerce.purchases set status='refunded' where organization_id=$1", [org]);
    assert.equal(await value(admin, "revoked_at is not null from cribwise_commerce.entitlement_grants where id=$1", [original]), true);
  });
  await t.test("1815 renewal funds one new move and cancellation stops access", async () => {
    const price = await value(admin, `configure_cribwise_price(
      (select id from cribwise_commerce.products where product_key='business_relocation'),
      'price_MonthlyMove',1200,'GBP','month',1,'v1','Monthly terms',true)`);
    await assert.rejects(value(member,
      "create_cribwise_commerce_purchase($1,gen_random_uuid(),'v1',true,$2)", [price, org]), /unavailable/);
    const purchase = await value(owner,
      "create_cribwise_commerce_purchase($1,gen_random_uuid(),'v1',true,$2)->>'purchaseId'", [price, org]);
    await admin.query("update cribwise_commerce.purchases set status='paid' where id=$1", [purchase]);
    await admin.query(`insert into cribwise_commerce.subscriptions(purchase_id,account_id,organization_id,price_id,
      provider_subscription_id,status,current_period_start,current_period_end,last_provider_event_created_at)
      values($1,$2,$3,$4,'sub_Moves','active',now()-interval '1 day',now()+interval '1 day',now())`,
      [purchase, a, org, price]);
    await value(owner, sponsor, [org, b, cap, "period-1"]);
    await assert.rejects(value(owner, sponsor, [org, b, cap, "period-2"]), /Paid relocation required/);
    await admin.query(`update cribwise_commerce.subscriptions set current_period_start=now(),
      current_period_end=now()+interval '1 month' where purchase_id=$1`, [purchase]);
    const grant = await value(owner, sponsor, [org, b, cap, "period-2"]);
    await admin.query("update cribwise_commerce.subscriptions set status='canceled' where purchase_id=$1", [purchase]);
    assert.equal(await value(admin, "revoked_at is not null from cribwise_commerce.entitlement_grants where id=$1", [grant]), true);
  });
  await t.test("1816–1817 audit minimisation and role boundaries", async () => {
    assert.equal(await value(admin, "exists(select from cribwise_business.audit_events where organization_id=$1 and actor_id=$2 and event='report.read')", [org, a]), true);
    for (const table of ["audit_events", "pilot_feedback", "pilot_offers", "shared_progress", "report_releases", "allocations"]) {
      await assert.rejects(owner.query("select * from cribwise_business." + table), { code: "42501" });
    }
    await value(owner, role, [org, c, "billing_admin", "active"]);
    await assert.rejects(value(outsider, role, [org, c, "manager", "active"]), /Owner approval required/);
    await assert.rejects(value(outsider, dashboard, [org]), /unavailable/);
    await value(owner, role, [org, c, "manager", "active"]);
    await assert.rejects(value(outsider, role, [org, a, "participant", "active"]), /Protected membership/);
    await assert.rejects(value(outsider, role, [org, c, "owner", "active"]), /Owner role/);
    await value(owner, role, [org, c, "manager", "revoked"]);
    await assert.rejects(value(outsider, dashboard, [org]), /unavailable/);
    await assert.rejects(value(outsider, report, [id]), /unavailable/);
  });
  await t.test("1818 a closed small cohort stays suppressed after reopening", async () => {
    await value(member, "cribwise_pilot_feedback($1,true,4,12,null)", [id]);
    await assert.rejects(value(member, "cribwise_pilot_offer($1,2000)", [org]), /unavailable/);
    await value(owner, "cribwise_pilot_offer($1,2000)", [org]);
    const review = await admin.query(sql("../review/relocation-pilot.sql"));
    assert.equal(review.rows[0].median_willingness_to_pay_gbp_minor, null);
    await value(owner, setStatus, [id, "closed"]);
    assert.equal((await value(owner, report, [id])).pilot, null);
    await value(owner, setStatus, [id, "open"]);
    await assert.rejects(value(member, "cribwise_pilot_feedback($1,true,1,5,true)", [id]), /unavailable/);
    await value(member, milestone, [id, "searching"]);
    await value(owner, role, [org, b, "participant", "revoked"]);
    assert.deepEqual(await value(member, "my_cribwise_relocations()"), []);
    await assert.rejects(value(member, milestone, [id, "moved"]), /unavailable/);
    assert.deepEqual((await value(owner, dashboard, [org]))[0].shared, []);
  });
  await t.test("1818 sufficiently large groups release rounded fixed statistics", async () => {
    const pid = await value(owner, "create_cribwise_relocation_programme($1,'Survey',null,20)", [org]);
    await admin.query(`with users as (
        insert into auth.users(id) select gen_random_uuid() from generate_series(1,20) returning id
      ), members as (
        insert into cribwise_commerce.organization_members(organization_id,account_id,role,status)
        select $1,id,'participant','active' from users returning account_id
      ), participants as (
        insert into cribwise_business.programme_participants(programme_id,account_id)
        select $2,account_id from members returning account_id
      ) insert into cribwise_business.pilot_feedback
        select account_id,$2,row_number() over()<=10,4,13,true from participants`, [org, pid]);
    await value(owner, setStatus, [pid, "closed"]);
    const released = (await value(owner, report, [pid])).pilot;
    assert.deepEqual(released, { completionPercent: 50, meanSatisfaction: 4,
      medianSearchHours: 13, reportedFeasiblePercent: null });
    await admin.query("delete from cribwise_business.pilot_feedback where programme_id=$1", [pid]);
    await value(owner, setStatus, [pid, "open"]);
    await value(owner, setStatus, [pid, "closed"]);
    assert.deepEqual((await value(owner, report, [pid])).pilot, released);
  });
}
