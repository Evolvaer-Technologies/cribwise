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
}
