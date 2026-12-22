import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sql } from "./database.mjs";

export async function postMoveTests(t,{admin,owner,member,a}) {
  const value = async (db,expr,args=[])=>Object.values((await db.query("select "+expr,args)).rows[0])[0];
  const home = await value(owner,"create_cribwise_residence('Archive','2020-01-01')");
  const call = (db,expr,...args)=>value(db,expr,[home,...args]);
  const token = await call(owner,"invite_cribwise_resident($1,true)");
  await value(member,"join_cribwise_residence($1,'Member')",[token]);
  const memberId = (await value(member,"list_cribwise_residences()")).find(h=>h.id===home).memberId;
  const profile = randomUUID();
  const read = "export_cribwise_residence($1)";
  const choices = "cribwise_living_choices($1,true)";
  let evaluation;
  await t.test("2111–12 private maintenance and editable tasks",async()=>{
    const save = "save_cribwise_home_entry($1,$2,'Repair',current_date,false)";
    await assert.rejects(call(member,save,"maintenance"),/unavailable/);
    await assert.rejects(call(owner,"save_cribwise_home_entry($1,'maintenance','Repair',current_date,false,null,null,gen_random_uuid())"),/Attachment/);
    for (const kind of ["maintenance","move-in","move-out"]) {
      const id = await call(owner,save,kind);
      await call(owner,"save_cribwise_home_entry($1,$2,'Done',current_date,true,$3)",kind,id);
    }
    assert.equal((await call(owner,read)).journal.entries.filter(e=>e.done).length,3);
    assert.equal((await call(member,read)).journal,undefined);
  });
  await t.test("2110 prior snapshot version, complete month and expenditure",async()=>{
    await admin.query(`insert into public.cribwise_housing_profiles(id,account_id,name,household_type,weekly_budget,
      preferred_areas,hard_constraints,destination_preferences,is_default)
      values($1,$2,'Living test','individual',200,'[]','[]','[]',false)`,[profile,a]);
    const snapshot = (await admin.query(`insert into cribwise_monitoring.financial_snapshots(owner_id,profile_id,
      scenario_id,calculation_version,currency,monthly_total_minor,cost_inputs,observed_at,created_at)
      values($1,$2,gen_random_uuid(),'previous','GBP',9900,'{"lowMinor":8000,"highMinor":12000}','2020-01-01','2020-01-01') returning id`,[a,profile])).rows[0].id;
    const forecast = await call(owner,"save_cribwise_home_forecast($1,'Prior',$2)",snapshot);
    const compare = "evaluate_cribwise_home_cost($1,$2,'2021-01-01',true)";
    await assert.rejects(call(owner,compare,forecast),/No recorded/);
    await call(owner,"add_cribwise_home_expense($1,'Rent','rent',10000,'2021-01-01','once','2021-01-01',$2)",
      JSON.stringify([{memberId,amountMinor:10000}]));
    const recent = await call(owner,"save_cribwise_home_forecast($1,'New',null,10000,null,null,'true-cost-v1')");
    await assert.rejects(call(owner,compare,recent),/prior forecast/);
    evaluation = await call(owner,compare,forecast);
    const {history} = await call(owner,read);
    assert.equal(history.forecasts.find(f=>f.id===forecast).version,"previous");
    assert.equal(history.evaluations[0].actual,10000);
    assert.equal((await call(member,read)).history,undefined);
  });
  await t.test("2115 central grants and revocation",async()=>{
    const trend = "cribwise_living_plus($1,'2021-01-01')";
    await assert.rejects(call(owner,trend),/unavailable/);
    await admin.query(`insert into cribwise_commerce.entitlement_grants(account_id,capability,source,source_reference,reason)
      values($1,'living.plus','promotion','living-test','Testing')`,[a]);
    const months = await call(owner,trend);
    assert.equal(months.length,12);
    assert.equal(months[0].total,null);
    assert.equal(months[11].total,10000);
    await admin.query("update cribwise_commerce.entitlement_grants set revoked_at=now() where source_reference='living-test'");
    await assert.rejects(call(owner,trend),/unavailable/);
  });
  await t.test("2113 and 2118 separate opt-ins, return window and suppression",async()=>{
    assert.equal((await call(owner,choices)).research,null);
    await assert.rejects(member.query("select * from cribwise_living_research.permissions"),{code:"42501"});
    const share = "share_cribwise_living_outcome($1,$2,'flat',4)";
    await call(owner,share,evaluation);
    assert.equal((await call(owner,choices)).pilot,null);
    await call(owner,"join_cribwise_living_pilot($1,5,0)");
    await call(owner,"withdraw_cribwise_living_study($1,'research')");
    assert.equal((await call(owner,choices)).research,null);
    assert.equal((await call(owner,choices)).pilot.returned_at,null);
    await admin.query("update cribwise_living_research.pilot set enrolled_at=now()-interval '31 days'");
    assert.ok((await call(owner,choices)).pilot.returned_at);
    await call(owner,share,evaluation);
    await admin.query("update cribwise_living_research.permissions set verified_at=now()");
    const release = sql("../review/living-release.sql");
    // Nine extra synthetic accounts bring both cohorts to the threshold.
    await admin.query("begin");
    try {
      await admin.query(`do $$
        declare who uuid; target uuid; rent uuid; prediction uuid; result uuid;
        begin
          for i in 1..9 loop
            insert into auth.users(id,raw_user_meta_data) values(gen_random_uuid(),'{}') returning id into who;
            insert into cribwise_living.homes(owner_id,name,starts) values(who,'Example','2020-01-01') returning id into target;
            insert into cribwise_living.series(home,label,category,amount,frequency,first_due,last_due)
              values(target,'Example','rent',10000,'once','2021-01-01','2021-01-01') returning id into rent;
            insert into cribwise_living.expenses(home,series,due) values(target,rent,'2021-01-01');
            insert into cribwise_living.forecasts(home,label,version,predicted,observed_at)
              values(target,'Example','previous',9900,'2020-01-01') returning id into prediction;
            insert into cribwise_living.evaluations(home,forecast,month,actual)
              values(target,prediction,'2021-01-01',10000) returning id into result;
            insert into cribwise_living_research.permissions(account,evaluation,category,outcome,verified_at)
              values(who,result,'flat',4,now());
            insert into cribwise_living_research.pilot(account,home,usefulness,monthly_pence) values(who,target,5,0);
          end loop;
        end $$`);
      await admin.query(release.replace("begin;","").replace("commit;",""));
      const report = await value(admin,"summary from cribwise_living_research.release");
      assert.deepEqual(report.cohorts,[{category:"flat",version:"previous",capped_mae_pence:100,
        scenario_coverage_percent:null,mean_housing_rating:4}]);
      assert.equal(report.pilot.usefulness,5);
      assert.equal(report.pilot.returned_days_30_to_36_percent,null);
    } finally { await admin.query("rollback"); }
    await admin.query(release);
    assert.deepEqual(await value(admin,"summary from cribwise_living_research.release"),{cohorts:[],pilot:null});
  });
  await t.test("2116–17 corrections, closure, revoked membership and erasure",async()=>{
    const share = (await call(member,read)).expenses[0].shares[0];
    await value(member,"confirm_cribwise_home_share($1)",[share.id]);
    await value(member,"record_cribwise_home_contribution($1,150,gen_random_uuid())",[share.id]);
    const id = (await call(member,read)).expenses[0].shares[0].contributions[0].id;
    const correct = "correct_cribwise_contribution($1,100)";
    await assert.rejects(value(owner,correct,[id]),/unavailable/);
    await value(member,correct,[id]);
    await call(owner,"close_cribwise_residence($1)");
    await assert.rejects(value(member,correct,[id]),/unavailable/);
    await assert.rejects(call(member,read),/unavailable/);
    await assert.rejects(call(owner,"invite_cribwise_resident($1,true)"),/closed/);
    assert.ok((await call(owner,read)).residence.closedAt);
    assert.equal((await call(owner,choices)).pilot,null);
    await call(owner,"delete_cribwise_residence($1)");
    await assert.rejects(call(owner,read),/unavailable/);
  });
  await admin.query("delete from public.cribwise_housing_profiles where id=$1",[profile]);
}
