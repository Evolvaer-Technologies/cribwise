import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { databaseTypes } from "./database-types.mjs";
import { database, sql } from "./database.mjs";

const files = readdirSync(new URL("../migrations/", import.meta.url))
  .filter(file => file.endsWith(".sql")).sort();
const baseline = ["001_private_groups.sql", "002_published_listings.sql",
  "003_account_library.sql", "004_group_access.sql"];
const tables = ["cribwise_group_comparisons", "cribwise_group_invites", "cribwise_group_members",
  "cribwise_groups", "cribwise_library", "cribwise_listings"];

async function snapshot(db, names) {
  const rows = {};
  for (const name of names) {
    rows[name] = (await db.query(`select * from public.${name} order by 1,2`)).rows;
    assert.ok(rows[name].length, name);
  }
  return rows;
}

for (const version of [0, 1, 2, 3, 4]) {
  test(version ? `upgrade populated 00${version} to head` : "initialize empty app schema", { timeout: 60000 }, async t => {
    assert.deepEqual(files.slice(0, baseline.length), baseline);
    assert.ok(!process.env.KW_SUPABASE_CI, "Upgrade fixtures require embedded PostgreSQL");
    const { admin } = await database(t);
    const schema = async () => (await admin.query(`
      select relname from pg_class where relnamespace='public'::regnamespace
      and relkind='r' and relname like 'cribwise%' order by relname`)).rows.map(row => row.relname);
    assert.deepEqual(await schema(), []);
    const apply = async list => {
      for (const file of list) await admin.query(sql("../migrations/" + file));
    };
    await apply(files.slice(0, version));
    const existing = await schema();
    if (version) {
      const expected = version === 1 ? tables.slice(0, 4)
        : version === 2 ? tables.filter(name => name !== "cribwise_library") : tables;
      assert.deepEqual(existing, expected);
      // The staging fixture's safety check references the library introduced in 003.
      if (version === 2) await admin.query(`
        insert into cribwise_listings(name,area,rent,bills,weeks,commute,beds,garden,move,
          source,listing_url,image_url,published)
        select 'Legacy home','Manchester',142.50,0,51,'12 min walk',2,false,'Sep 2027',
          'OpenRent','https://example.invalid/home','https://example.invalid/photo',published
        from (values (true),(false)) as fixture(published)`);
      if (version >= 3) await admin.query(sql("../staging/catalogue.sql"));
      await admin.query(sql("./upgrade.sql"));
      if (version >= 3) await admin.query(`
        insert into cribwise_library(user_id,kind,item_id,payload)
        select id,'comparison','legacy','{"id":"legacy","options":[{"name":"A"},{"name":"B"}]}'
        from auth.users`);
    }
    const before = await snapshot(admin, existing);
    await apply(files.slice(version));
    if (!version) {
      await databaseTypes(admin);
      // A fresh install must keep the original extension functions, not wrap them.
      const { rows } = await admin.query(`
        select count(*)::int as originals from pg_depend d
        join pg_extension e on e.oid=d.refobjid
        where d.classid='pg_proc'::regclass and d.refclassid='pg_extension'::regclass
          and d.deptype='e' and e.extname='pgcrypto'
          and d.objid in ('public.digest(text,text)'::regprocedure,
                          'public.gen_random_bytes(integer)'::regprocedure)`);
      assert.deepEqual(rows, [{ originals: 2 }]);
    }
    const current = await schema();
    assert.equal(current.length, 41);
    for (const table of current.filter(name => !tables.includes(name))) {
      if (["cribwise_property_features", "cribwise_housing_profiles",
        "cribwise_housing_profile_versions"].includes(table)) continue;
      assert.equal((await admin.query(`select 1 from public.${table} limit 1`)).rowCount, 0, table);
    }
    assert.equal(
      (await admin.query("select count(*)::int from cribwise_housing_profiles")).rows[0].count,
      version ? 1 : 0,
    );
    if (version) {
      const { rows } = await admin.query(`
        select name,household_type,weekly_budget,preferred_areas
        from cribwise_housing_profiles`);
      assert.deepEqual(rows, [{
        name: "Legacy profile",
        household_type: "shared_household",
        weekly_budget: 145,
        preferred_areas: ["Leeds", "Bristol", "York", "Bath"],
      }]);
    }
    assert.deepEqual((await admin.query("select enabled from cribwise_property_features")).rows, [{enabled:false}]);
    for (const name of tables) assert.ok(current.includes(name), name);
    assert.deepEqual(await snapshot(admin, existing), before);
    const { rows } = await admin.query(`
      select count(*) filter (where not relrowsecurity)::int as exposed,
        exists(select from pg_policies where schemaname='public' and tablename='cribwise_groups'
          and policyname='owners see their own groups') as owner_policy,
        has_function_privilege('authenticated','private.add_cribwise_group_owner()', 'execute') as trigger_exec
      from pg_class where relnamespace='public'::regnamespace and relkind='r' and relname like 'cribwise%'`);
    assert.deepEqual(rows, [{ exposed: 0, owner_policy: true, trigger_exec: false }]);
  });
}

test("account deletion schedule requires the grace period and runs as service_role", async t => {
  const { admin } = await database(t);
  for (const file of files.filter(name => name < "032")) {
    await admin.query(sql("../migrations/" + file));
  }
  // Capture the job without installing pg_cron or scheduling background work.
  await admin.query(`
    create schema cron;
    create table cron.jobs(name text, schedule text, command text);
    create function cron.schedule(text,text,text) returns void language sql as
      'insert into cron.jobs values ($1,$2,$3)';
  `);
  const schedule = sql("../workers/schedule-account-deletions.sql");
  await assert.rejects(admin.query(schedule), /Apply migration 032/);
  await admin.query("rollback");
  await admin.query(sql("../migrations/032_deletion_grace_period.sql"));
  await admin.query(schedule);
  const { rows } = await admin.query("select * from cron.jobs");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].schedule, "17 * * * *");
  await admin.query("begin");
  await admin.query(rows[0].command);
  assert.equal((await admin.query("select current_user")).rows[0].current_user, "service_role");
  await admin.query("rollback");
});

test("assistant retention schedule requires migration 037 and runs as service_role", async t => {
  const { admin } = await database(t);
  for (const file of files.filter(name => name < "037_grounded_assistant_privacy.sql")) {
    await admin.query(sql("../migrations/" + file));
  }
  await admin.query(`
    create schema cron;
    create table cron.jobs(name text, schedule text, command text);
    create function cron.schedule(text,text,text) returns void language sql as
      'insert into cron.jobs values ($1,$2,$3)';
  `);
  const schedule = sql("../workers/schedule-ai-data-purge.sql");
  await assert.rejects(admin.query(schedule), /Apply migration 037/);
  await admin.query("rollback");
  await admin.query(sql("../migrations/037_grounded_assistant_privacy.sql"));
  await admin.query("drop schema cron cascade");
  await assert.rejects(admin.query(schedule), /Enable the pg_cron extension/);
  await admin.query("rollback");
  await admin.query(`
    create schema cron;
    create table cron.jobs(name text, schedule text, command text);
    create function cron.schedule(text,text,text) returns void language sql as
      'insert into cron.jobs values ($1,$2,$3)';
  `);
  await admin.query(schedule);
  const { rows } = await admin.query("select * from cron.jobs");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].schedule, "23 3 * * *");
  await admin.query("begin");
  await admin.query(rows[0].command);
  assert.equal((await admin.query("select current_user")).rows[0].current_user, "service_role");
  await admin.query("rollback");
});
