import { sql } from "./database.mjs";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";

export async function externalApiTests(t, { admin, connect, owner, member }) {
  const scalar = async (db, sql, args = []) => Object.values((await db.query("select " + sql, args)).rows[0])[0];
  const org = await scalar(owner, "register_cribwise_business('API pilot','api-pilot','api@example.test')");
  const [one, two] = await Promise.all([connect(), connect()]);
  for (const db of [one, two]) await db.query("set role service_role");
  const issue = "issue_cribwise_api_key($1,$2,now()+interval '1 hour')";
  const digest = key => createHash("sha256").update(key.secret).digest("hex");
  const start = (db, key, request = randomUUID(), ref = null) =>
    scalar(db, "begin_cribwise_api_request($1,$2,$3,null,1)", [digest(key), request, ref]);
  const finish = (lease, success = true) =>
    scalar(two, "finish_cribwise_api_request($1,$2)", [lease, success]);
  const scopes = ["rents:list", "rents:read"];
  await assert.rejects(scalar(owner, issue, [org, scopes]), /Unavailable/);
  await admin.query(`insert into cribwise_api.clients(org,enabled,expires_at,scopes,concurrency,
    included,overage_limit,overage_pence) values($1,true,now()+interval '1 day',$2,1,2,1,7)`, [org, scopes]);
  const key = await scalar(owner, issue, [org, scopes]);
  const limited = await scalar(owner, issue, [org, ["rents:read"]]);
  const ref = randomUUID();
  await t.test("1904 owner-only creation, scoped permissions and digest-only storage", async () => {
    await assert.rejects(scalar(member, issue, [org, scopes]), /Unavailable/);
    await assert.rejects(scalar(owner, issue, [org, ["other"]]), /Unavailable/);
    assert.ok(/^kw_live_[a-f0-9]{64}$/.test(key.secret));
    assert.equal(await scalar(admin, "digest=$1 from cribwise_api.credentials where id=$2", [digest(key), key.id]), true);
    const list = await scalar(owner, "list_cribwise_api_keys($1)", [org]);
    assert.deepEqual(Object.keys(list[0]).sort(), ["createdAt","expiresAt","id","revokedAt","scopes"]);
    assert.deepEqual(await scalar(member, "list_cribwise_api_keys($1)", [org]), []);
    await assert.rejects(start(owner, key), { code: "42501" });
    await assert.rejects(one.query("select * from cribwise_api.credentials"), { code: "42501" });
    assert.equal((await start(one, limited)).error, "forbidden");
  });
  await t.test("1902 all rights required before projection and rechecked on completion", async () => {
    await admin.query("insert into cribwise_api.sources(source) values('Rightmove')");
    await admin.query(`insert into cribwise_api.observations(reference,listing_id,source,area,weekly_minor,basis,observed_at,valid_until)
      select $1,id,source,area,rent*100,'room',now(),now()+interval '1 day' from public.cribwise_listings
      where source='Rightmove' limit 1`, [ref]);
    assert.equal((await start(one, key, randomUUID(), ref)).error, "not_found");
    await admin.query(`update cribwise_api.sources set display=true,commercial_processing=true,
      attribution='Test only',retention_seconds=60,reviewed_at=now(),valid_until=now()+interval '1 day'`);
    assert.equal((await start(one, key, randomUUID(), ref)).error, "not_found");
    await admin.query("update cribwise_api.sources set redistribution=true");
    const hold = await start(one, key);
    assert.equal(hold.rows.length, 1);
    assert.equal(hold.rows[0].reference, ref);
    assert.equal(hold.rows[0].evidence.retentionSeconds, 60);
    await admin.query("update cribwise_api.sources set display=false");
    assert.equal(await finish(hold.lease), false);
    await admin.query("update cribwise_api.sources set display=true");
  });
  await t.test("1905 concurrent workers share capacity and abandoned leases expire", async () => {
    const race = await Promise.all([start(one, key), start(two, limited, randomUUID(), ref)]);
    assert.equal(race.filter(x => x.error === "concurrency_limit").length, 1);
    const pending = race.find(x => x.lease);
    await admin.query("update cribwise_api.meter set deadline=now() where lease=$1", [pending.lease]);
    const next = await start(one, key);
    assert.ok(next.lease);
    assert.equal(await finish(pending.lease), false);
    assert.equal(await finish(next.lease, false), false);
  });
  await t.test("1906 retries, duplicate completions, weighted allowances and overage cap", async () => {
    const id = randomUUID();
    const failed = await start(one, key, id);
    assert.equal((await start(two, key, id)).error, "duplicate");
    await finish(failed.lease, false);
    const retry = await start(two, key, id);
    assert.equal(retry.units, 2);
    assert.equal(await finish(failed.lease), false);
    assert.equal(await finish(retry.lease), true);
    assert.equal(await finish(retry.lease), true);
    assert.equal((await start(one, key, id)).error, "duplicate");
    const final = await start(one, limited, randomUUID(), ref);
    assert.equal(final.units, 1);
    assert.equal(await finish(final.lease), true);
    assert.equal((await start(one, key, randomUUID(), ref)).error, "quota_exceeded");
    assert.equal(await scalar(admin, "sum(amount_pence)::int from cribwise_api.meter where org=$1", [org]), 7);
    const usage = "cribwise_api_usage($1,date_trunc('month',now() at time zone 'UTC')::date)";
    await assert.rejects(scalar(member, usage, [org]), /Unavailable/);
    const summary = await scalar(owner, usage, [org]);
    assert.deepEqual(summary, { month: summary.month, currency: "GBP", allowance: 2, used: 3, requests: 2,
      overageUnits: 1, overageMinor: 7 });
    assert.equal(await scalar(admin, "used from cribwise_api.balance where org=$1", [org]), 3);
  });
  await t.test("1904–1905 revocation during delivery, minute and monthly caps", async () => {
    await admin.query("update cribwise_api.clients set overage_limit=10 where org=$1", [org]);
    const hold = await start(one, key);
    await assert.rejects(scalar(member, "revoke_cribwise_api_key($1,$2)", [org, key.id]), /Unavailable/);
    assert.equal(await scalar(owner, "revoke_cribwise_api_key($1,$2)", [org, key.id]), true);
    assert.equal(await finish(hold.lease), false);
    assert.equal((await start(two, key)).error, "unauthorized");
    await admin.query("update cribwise_api.clients set per_minute=1 where org=$1", [org]);
    await start(one, limited);
    assert.equal((await start(two, limited)).error, "rate_limited");
    await admin.query("update cribwise_api.clients set per_minute=100,monthly_requests=1 where org=$1", [org]);
    assert.equal((await start(two, limited)).error, "quota_exceeded");
  });
  await t.test("1911/1917 licensed community release requires two sufficiently large eligible cells", async () => {
    const extended = [...scopes, "properties:read","locations:read","true-cost:read","decisions:read","community:read"];
    await admin.query(`update cribwise_api.clients set scopes=$2,monthly_requests=1000,
      per_minute=100,overage_limit=100 where org=$1`, [org,extended]);
    const all = await scalar(owner, issue, [org,extended]);
    const read = (product, k = all) => scalar(one,
      "begin_cribwise_product_request($1,$2,$3,$4,null,1)", [product+":read",digest(k),randomUUID(),ref]);
    assert.equal((await read("properties",limited)).error, "forbidden");
    await admin.query(`insert into cribwise_api.sources values
      ('Survey',true,true,true,'Public aggregate',0,now(),now()+interval '1 day')`);
    await admin.query(`insert into cribwise_api.publications(reference,product,source,observed_at,valid_until,
      approved_at,quiet,noisy,public_consent_verified) values
      ($1,'community','Survey',now(),now()+interval '1 day',now(),9,20,true)`,[ref]);
    assert.equal((await read("community")).error, "not_found");
    await assert.rejects(admin.query("update cribwise_api.publications set quiet=20"), /cohorts/);
    await assert.rejects(admin.query("delete from cribwise_api.publications where reference=$1",[ref]), /consent/);
    const otherRef = randomUUID();
    await admin.query(`insert into cribwise_api.sources values
      ('OpenRent',true,true,true,'Synthetic test',0,now(),now()+interval '1 day')`);
    await admin.query(`insert into cribwise_api.observations(reference,listing_id,source,area,weekly_minor,basis,observed_at,valid_until)
      select $1,id,source,area,rent*100,'room',now(),now()+interval '1 day' from public.cribwise_listings
      where source='OpenRent' limit 1`, [otherRef]);
    const community = () => scalar(one,
      "begin_cribwise_product_request('community:read',$1,$2,$3,null,1)", [digest(all),randomUUID(),otherRef]);
    await admin.query(`insert into cribwise_api.publications(reference,product,source,observed_at,valid_until,
      approved_at,quiet,noisy) values ($1,'community','Survey',now(),now()+interval '1 day',now(),15,10)`,[otherRef]);
    assert.equal((await community()).error, "not_found");
    await admin.query("update cribwise_api.publications set public_consent_verified=true");
    const release = await community();
    assert.deepEqual(release.rows[0].facts, { quietPercent: 60 });
    await admin.query("update cribwise_api.sources set redistribution=false where source='Survey'");
    assert.equal(await finish(release.lease), false);
    assert.equal((await community()).error, "not_found");
    await admin.query(`insert into cribwise_api.publications(reference,product,source,observed_at,valid_until,
      approved_at,bedrooms,garden,station_walk_minutes) values
      ($1,'properties','Rightmove',now(),now()+interval '1 day',now(),5,true,null),
      ($1,'locations','Rightmove',now(),now()+interval '1 day',now(),null,null,12)`,[ref]);
    for (const name of ["properties","decisions","true-cost","locations"]) {
      const hold = await read(name);
      assert.ok(hold.lease, name);
      assert.equal(await finish(hold.lease),true);
    }
    await assert.rejects(owner.query("select * from cribwise_api.publications"), { code: "42501" });
  });
  await t.test("1914 sandbox keys are isolated, rate limited and revocable", async () => {
    const manage = "manage_cribwise_sandbox_key($1,$2)";
    await assert.rejects(scalar(member,manage,[org,true]),/Unavailable/);
    const sandbox = {secret:await scalar(owner,manage,[org,true])};
    const admit = (k, id=randomUUID()) => scalar(one,"admit_cribwise_sandbox($1,$2)",[digest(k),id]);
    assert.equal((await start(one,sandbox)).error,"unauthorized");
    assert.equal(await admit(limited),"unauthorized");
    const id = randomUUID();
    assert.equal(await admit(sandbox,id),"ok");
    assert.equal(await admit(sandbox,id),"duplicate");
    await one.query("begin");
    for (let i=0;i<30;i++) await admit(sandbox);
    assert.equal(await admit(sandbox),"rate_limited");
    await one.query("commit");
    await scalar(owner,manage,[org,false]);
    assert.equal(await admit(sandbox),"unauthorized");
    assert.equal(await scalar(admin,"count(*)::int from cribwise_api.meter where request_id=$1",[id]),0);
  });
  await t.test("1915/1918 operations and pilot reports exclude individual responses", async () => {
    await scalar(one,"record_cribwise_api_health(false,'properties',200,30)");
    await scalar(one,"record_cribwise_api_health(false,'properties',503,60)");
    await assert.rejects(scalar(member,"submit_cribwise_api_pilot($1,true,30,1000)",[org]),/Unavailable/);
    await scalar(owner,"submit_cribwise_api_pilot($1,true,30,1000)",[org]);
    await admin.query(`insert into cribwise_api.pilot_costs select org,period_start,1000,150,100,50
      from cribwise_api.balance where org=$1`,[org]);
    const [survey,health,economics] = await admin.query(sql("../review/api-pilot.sql"));
    assert.equal(survey.rowCount,0);
    assert.equal(Number(health.rows[0].success_percent),50);
    assert.equal(Number(economics.rows[0].costs),300);
  });
}
