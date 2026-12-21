import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function livingTests(t, { admin, owner, member, outsider, anon, a, b }) {
  const value = async (client, expression, args=[]) =>
    Object.values((await client.query("select "+expression, args)).rows[0])[0];
  const list = db => value(db,"list_cribwise_residences()");
  const alerts = async db => (await value(db,"list_cribwise_monitor_alerts(100)"))
    .filter(row => row.deep_link==="/my-home");
  const listing = "10100000-0000-4000-8000-000000000001";
  const create = "create_cribwise_residence('Private home',current_date,$1,current_date+20,current_date+10)";
  const home = await value(owner,create,[listing]);
  const [initial] = await list(owner);
  const self = initial.memberId;
  const month = "date_trunc('month',current_date)::date";
  const expenses = (client,when=month) => value(client,"list_cribwise_home_expenses($1,"+when+")",[home]);
  const invite = "invite_cribwise_resident($1,true)";
  const join = "join_cribwise_residence($1,'Taylor')";
  const contribute = "record_cribwise_home_contribution($1,$2,$3)";
  let resident, bill, share;
  await t.test("2101–03 occupancy stays private and joining requires a fresh invitation", async () => {
    assert.equal(initial.role,"owner");
    assert.ok(initial.tenancy.renewal);
    await assert.rejects(list(anon),{code:"42501"});
    assert.deepEqual(await list(outsider),[]);
    await assert.rejects(value(member,create,["10100000-0000-4000-8000-000000000003"]),/unavailable/);
    for (const table of ["homes","members","invites","series","expenses","allocations","contributions","utilities","documents","dates","reads"])
      await assert.rejects(owner.query("select * from cribwise_living."+table),{code:"42501"});
    const publicRow = await value(anon,"to_jsonb(l) from public.cribwise_listings l where id=$1",[listing]);
    assert.ok(publicRow && !JSON.stringify(publicRow).includes(home));
    await assert.rejects(value(member,invite,[home]),/unavailable/);
    const old = await value(owner,invite,[home]);
    const code = await value(owner,invite,[home]);
    await assert.rejects(value(outsider,join,[old]),/unavailable/);
    assert.equal(await value(member,join,[code]),home);
    await assert.rejects(value(outsider,join,[code]),/unavailable/);
    const [joined] = await list(member);
    assert.equal(joined.tenancy,null);
    assert.equal(joined.role,"member");
    assert.equal(JSON.stringify(joined).includes(a),false);
    resident = joined.memberId;
    await assert.rejects(value(member,"update_cribwise_tenancy($1,current_date)",[home]),/unavailable/);
    await assert.rejects(value(member,"delete_cribwise_residence($1)",[home]),/unavailable/);
  });
  const createExpense = "add_cribwise_home_expense($1,'Water','utility',1051,current_date,'once',current_date,$2)";
  await t.test("2104–05 exact pence, validated splits, calendar anchors and cancellation", async () => {
    const parts = JSON.stringify([{ memberId: self, amountMinor: 526 }, { memberId: resident, amountMinor: 525 }]);
    await assert.rejects(value(member,createExpense,[home,parts]),/unavailable/);
    for (const bad of [0,1050,1051.5,-4]) await assert.rejects(value(owner,createExpense,
      [home,JSON.stringify([{memberId:self,amountMinor:bad}])]));
    await value(owner,createExpense,[home,parts]);
    const schedule = await value(owner,`add_cribwise_home_expense($1,'Rent','rent',80000,
      '2028-01-31','monthly','2028-03-31',$2)`, [home,JSON.stringify([{memberId:self,amountMinor:80000}])]);
    const due = await value(admin,"array_agg(due::text order by due) from cribwise_living.expenses where series=$1",[schedule]);
    assert.deepEqual(due,["2028-01-31","2028-02-29","2028-03-31"]);
    await value(owner,"stop_cribwise_home_expense($1,'2028-03-01')",[schedule]);
    assert.equal(await value(admin,"count(*)::int from cribwise_living.expenses where series=$1",[schedule]),2);
    [bill] = (await expenses(owner)).filter(e=>e.category==="utility");
    assert.equal(bill.shares.length,2);
    const mine = await expenses(member);
    assert.equal(mine.length,1);
    assert.equal(mine[0].shares.length,1);
    share = mine[0].shares[0].id;
    await assert.rejects(expenses(outsider),/unavailable/);
  });
  await t.test("2106 agreement, contribution retries and total protection",async () => {
    const request = randomUUID();
    await assert.rejects(value(member,contribute,[share,100,request]),/unavailable/);
    await assert.rejects(value(owner,"confirm_cribwise_home_share($1)",[share]),/unavailable/);
    await value(member,"confirm_cribwise_home_share($1)",[share]);
    await assert.rejects(value(owner,contribute,[share,100,request]),/unavailable/);
    const id = await value(member,contribute,[share,100,request]);
    assert.equal(await value(member,contribute,[share,100,request]),id);
    await assert.rejects(value(member,contribute,[share,101,request]),/conflict/);
    await assert.rejects(value(member,contribute,[share,426,randomUUID()]),/exceeds/);
    assert.equal((await expenses(member))[0].shares[0].contributions.length,1);
    await assert.rejects(value(owner,"stop_cribwise_home_expense($1,current_date)",[bill.series]),/contributions/);
  });
  await t.test("2107 vault rechecks ownership, deletion and expiry",async () => {
    const doc = (await owner.query(`insert into public.cribwise_tenancy_documents(filename,content)
      values('lease.txt','Private clause') returning id`)).rows[0].id;
    const link = "cribwise_home_documents($1,$2)";
    await assert.rejects(value(member,link,[home,doc]),/unavailable/);
    assert.equal(await value(member,"count(*)::int from public.cribwise_tenancy_documents where id=$1",[doc]),0);
    assert.deepEqual(await value(owner,link,[home,doc]),[doc]);
    await admin.query("update public.cribwise_tenancy_documents set expires_at=now()-interval '1 day' where id=$1",[doc]);
    assert.deepEqual(await value(owner,link,[home,null]),[]);
    await admin.query("select private.purge_cribwise_ai_data()");
    const active = (await owner.query(`insert into public.cribwise_tenancy_documents(filename,content)
      values('second.txt','Private clause') returning id`)).rows[0].id;
    assert.deepEqual(await value(owner,link,[home,active]),[active]);
    await owner.query("delete from public.cribwise_tenancy_documents where id=$1",[active]);
    assert.equal(await value(admin,"count(*)::int from cribwise_living.documents where document=$1",[active]),0);
    assert.equal(await value(admin,"count(*)::int from cribwise_living.documents where document=$1",[doc]),0);
  });
  await t.test("2108 reminders are private, preference-aware and disappear on completion",async () => {
    const titles = (await alerts(owner)).map(x=>x.title);
    for (const title of ["Tenancy starts","Tenancy ends","Renewal","Household expense due"]) assert.ok(titles.includes(title));
    assert.deepEqual(await alerts(outsider),[]);
    const rows = await alerts(member);
    assert.equal(rows.length,1);
    assert.equal(rows[0].id,share);
    await assert.rejects(value(outsider,"mark_cribwise_monitor_alert_read($1)",[share]),/unavailable/);
    await value(member,"mark_cribwise_monitor_alert_read($1)",[share]);
    assert.ok((await alerts(member))[0].read_at);
    await admin.query("insert into cribwise_monitoring.notification_preferences(account_id,categories) values($1,'{}')",[b]);
    assert.deepEqual(await alerts(member),[]);
    await admin.query("delete from cribwise_monitoring.notification_preferences where account_id=$1",[b]);
    await value(member,contribute,[share,425,randomUUID()]);
    assert.deepEqual(await alerts(member),[]);
  });
  await t.test("2109 observations validate unit, provenance and inclusive period, revoked users lose access",async () => {
    const observe = "record_cribwise_home_utility($1,'water',current_date-30,current_date,'1.250',$2,'bill')";
    await assert.rejects(value(member,observe,[bill.id,"m3"]),/unavailable/);
    await assert.rejects(value(owner,observe,[bill.id,"kWh"]),{code:"23514"});
    await value(owner,observe,[bill.id,"m3"]);
    const observation = (await expenses(owner)).find(x=>x.id===bill.id).observation;
    assert.equal(observation.quantity,"1.250");
    assert.equal(observation.source,"bill");
    assert.equal((await expenses(member))[0].observation,null);
    await value(owner,"remove_cribwise_resident($1,$2)",[home,resident]);
    await assert.rejects(expenses(member),/unavailable/);
    assert.deepEqual(await list(member),[]);
    const former = randomUUID();
    await admin.query("insert into auth.users(id) values($1)",[former]);
    const account = (await admin.query("insert into cribwise_living.members(home,account,nickname) values($1,$2,'Private name') returning id",[home,former])).rows[0];
    await admin.query("delete from auth.users where id=$1",[former]);
    assert.equal(await value(admin,"nickname from cribwise_living.members where id=$1",[account.id]),"Former member");
    await value(owner,"delete_cribwise_residence($1)",[home]);
    assert.deepEqual(await list(owner),[]);
    assert.deepEqual(await alerts(owner),[]);
  });
}
