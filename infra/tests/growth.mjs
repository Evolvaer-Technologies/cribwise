import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function growthTests(t,{admin,anon,first,second,limited,a,b,c,grant,value,denied}) {
  const rpc=(db,action,input={})=>value(db,"cribwise_growth($1,$2)",[action,input]);
  const preferences={policy:1,analytics:true,experiments:false,channel:"search"};
  const listings=(await admin.query(`insert into cribwise_listings
    (name,area,rent,bills,weeks,commute,beds,move,source,listing_url,image_url,published)
    select 'Test '||n,'Reviewed district',100+n,10,52,'15 min',2,'Sep 2027',
    case when n<=5 then 'Amber' else 'OpenRent' end,'https://catalogue.local/'||n,
    'https://catalogue.local/img',n<=10 from generate_series(1,11) n returning id`)).rows.map(r=>r.id);
  const scope={version:1,origin:"published_listing",listingIds:listings.slice(0,2)};
  const event={...scope,id:randomUUID(),name:"compare"};
  await t.test("2301–03 no default tracking, strict contract, independent consent and duplicate handling",async()=>{
    await denied(rpc(anon,"status"));
    await denied(rpc(first,"consent",preferences));
    await admin.query("insert into cribwise_growth.settings(enabled) values(true)");
    await denied(rpc(first,"event",event));
    await denied(first.query("select * from cribwise_growth.events"));
    await assert.rejects(rpc(first,"consent",{...preferences,analytics:false}));
    await rpc(first,"consent",preferences);
    await denied(rpc(first,"assign",scope));
    for(const extra of [{version:2},{note:"private"},{origin:"demo"},{origin:"user_private"},
      {name:"raw_search"},{listingIds:[listings[0],listings[10]]},{listingIds:[listings[0],listings[0]]},
      {listingIds:[listings[0],"10100000-0000-4000-8000-000000000001"]}])
      await assert.rejects(rpc(first,"event",{...event,...extra}));
    assert.deepEqual(await rpc(first,"event",event),{recorded:true});
    assert.deepEqual(await rpc(first,"event",event),{recorded:false});
    await assert.rejects(rpc(first,"event",{...event,name:"chosen"}),/conflict/);
    const row=await value(admin,"to_jsonb(e) from cribwise_growth.events e");
    assert.deepEqual(Object.keys(row).sort(),["event_id","name","recorded_at","subject","version"]);
    assert.equal(await value(admin,"count(*)::int from cribwise_growth.events"),1);
  });
  await t.test("2304–09 only live dashboards, consistent assignment, first exposure and revocation",async()=>{
    await grant(a,["analytics"]);
    const report="cribwise_growth_summary()";
    await denied(value(first,report));
    await admin.query("update cribwise_admin.deployment set environment='live'");
    await denied(value(second,report));
    assert.deepEqual((await value(first,report)).metrics,[]);
    await rpc(first,"consent",{...preferences,experiments:true});
    assert.deepEqual(await rpc(first,"assign",scope),{});
    await admin.query("update cribwise_growth.experiments set active=true,rollout=100");
    await assert.rejects(rpc(first,"expose",scope),/Assignment/);
    const arm=await rpc(first,"assign",scope);
    assert.ok(["control","specific"].includes(arm.variant));
    assert.deepEqual(await rpc(first,"assign",scope),arm);
    const exposure=()=>value(admin,"exposed_at::text from cribwise_growth.assignments");
    assert.equal(await exposure(),null);
    await rpc(first,"expose",scope);
    const at=await exposure();
    await rpc(first,"expose",scope);
    assert.ok(at);
    assert.equal(await exposure(),at);
    await rpc(first,"consent",preferences);
    assert.equal(await value(admin,"count(*)::int from cribwise_growth.assignments"),0);
    await rpc(first,"consent",{...preferences,experiments:true});
    assert.deepEqual(await rpc(first,"assign",scope),arm);
    await admin.query("update cribwise_growth.experiments set active=false");
    assert.deepEqual(await rpc(first,"expose",scope),{});
    await admin.query("begin");
    try {
      await admin.query(`do $$
      declare who uuid; participant uuid;
      begin
        for i in 1..20 loop
          insert into auth.users(id,raw_user_meta_data) values(gen_random_uuid(),'{}') returning id into who;
          insert into cribwise_growth.participants(account,experiments,consented,channel)
            values(who,true,now()-interval '16 days','direct') returning subject into participant;
          insert into cribwise_growth.assignments(subject,experiment,variant,assigned_at,exposed_at)
            values(participant,'calculator-copy-v1',case when i<=10 then 'control' else 'specific' end,
              now()-interval '15 days',now()-interval '15 days');
          insert into cribwise_growth.events(subject,event_id,version,name,recorded_at)
            values(participant,gen_random_uuid(),1,'compare',now()-interval '15 days'),
                  (participant,gen_random_uuid(),1,'view',now()-interval '7 days'),
                  (participant,gen_random_uuid(),1,'tool_opened',now()-interval '16 days');
          if i>10 then
            insert into cribwise_growth.events(subject,event_id,version,name,recorded_at)
              values(participant,gen_random_uuid(),1,'tool_opened',now()-interval '14 days');
          end if;
        end loop;
      end $$`);
      await admin.query("set local role authenticated");
      await admin.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
        [a,JSON.stringify({role:"authenticated",sub:a,aal:"aal2",is_anonymous:false,amr:[{method:"totp",timestamp:Math.floor(Date.now()/1000)}]})]);
      const totals=await value(admin,report);
      assert.equal(totals.metrics.find(x=>x.metric==="Returned in week 2").participants,20);
      assert.equal(totals.evaluation.find(x=>x.variant==="specific").opens_pct,100);
      assert.equal(totals.evaluation.find(x=>x.variant==="control").opens_pct,0);
      assert.doesNotMatch(JSON.stringify(totals),/subject|event_id|account_id/);
    } finally {await admin.query("rollback");}
    await admin.query("update cribwise_admin.deployment set environment='fixture'");
  });
  await t.test("2310 single-use attribution, no referrer disclosure and withdrawal cascade",async()=>{
    const {code}=await rpc(first,"invite");
    await assert.rejects(rpc(first,"consent",{...preferences,code}));
    await rpc(second,"consent",{...preferences,code});
    const status=await rpc(second,"status");
    assert.equal(status.channel,"referral");
    assert.ok(!JSON.stringify(status).includes(a));
    await assert.rejects(rpc(limited,"consent",{...preferences,code}),/Invitation/);
    await rpc(first,"invite");
    await rpc(first,"withdraw");
    await denied(rpc(first,"event",event));
    for(const table of ["events","assignments","invites"])
      assert.equal(await value(admin,"count(*)::int from cribwise_growth."+table),0);
    await admin.query("update cribwise_growth.participants set consented=now()-interval '181 days' where account=$1",[b]);
    await value(admin,"cribwise_growth.purge()");
    assert.equal((await rpc(second,"status")).analytics,false);
  });
  await t.test("2312–13 reviewed geography, source eligibility, draft and expiry isolation",async()=>{
    const read=()=>value(anon,"cribwise_area_guides()");
    await admin.query(`insert into cribwise_growth.guides(slug,area,editorial,reviewed_at,expires)
      values('reviewed','Reviewed district',repeat('Editorial context. ',20),now(),now()+interval '5 days')`);
    for(const source of ["Amber","OpenRent"]) {
      await admin.query(`insert into cribwise_api.sources(source,display,commercial_processing,redistribution,attribution,
        retention_seconds,reviewed_at,valid_until) values($1,true,true,true,$1,500000,now(),now()+interval '1 day')
        on conflict(source) do update set display=true,commercial_processing=true,redistribution=true,
        attribution=$1,retention_seconds=500000,reviewed_at=now(),valid_until=now()+interval '1 day'`,[source]);
    }
    await admin.query(`insert into cribwise_api.observations(listing_id,source,area,weekly_minor,basis,observed_at,valid_until)
      select id,source,area,rent*100,'property',now(),now()+interval '1 day' from cribwise_listings where area='Reviewed district'`);
    assert.deepEqual(await read(),[]);
    await admin.query("update cribwise_growth.guides set published=true");
    const [guide]=await read();
    assert.equal(guide.listings,10);
    assert.equal(guide.weekly_minor,10500);
    assert.doesNotMatch(JSON.stringify(guide),/catalogue.local|listing_id|address/);
    await admin.query("update cribwise_api.sources set redistribution=false where source='Amber'");
    assert.deepEqual(await read(),[]);
  });
  await t.test("2314–15 feedback stays separate, invalid payloads and demo feedback rejected",async()=>{
    const count=()=>value(admin,"count(*)::int from cribwise_evidence_records");
    const before=await count();
    const rating={context:"comparison",rating:"incorrect",listingIds:scope.listingIds};
    await rpc(limited,"feedback",rating);
    await assert.rejects(rpc(limited,"feedback",{...rating,comment:"private"}));
    await assert.rejects(rpc(limited,"feedback",{...rating,listingIds:[listings[0],listings[10]]}));
    assert.equal(await value(admin,"count(*)::int from cribwise_growth.feedback where account=$1",[c]),1);
    assert.equal(await count(),before);
    assert.equal(await value(admin,"count(*)::int from cribwise_growth.events"),0);
  });
}
