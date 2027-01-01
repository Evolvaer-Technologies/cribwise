import {propertyDiscussions} from "./property-discussions.mjs";
import { energyTariffs } from "./energy-tariffs.mjs";
import { providerDatabase } from "./providers.mjs";
import { enrichmentJobs } from "./enrichment-jobs.mjs";
import { proactiveIntelligence } from "./proactive-intelligence.mjs";
import { commercialTests } from "./commercial.mjs";
import { passportDatabase } from "./passport.mjs";
import { deduplication } from "./deduplication.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Runs inside the isolated RLS suite, after its original six-table scenarios.
export async function propertyDatabase(t, admin, actor, anon, connect) {
  const a = randomUUID(),
    b = randomUUID();
  const alice = await actor(a),
    bob = await actor(b);
  const insert = async (statement, args = []) =>
    (await admin.query(statement + " returning id", args)).rows[0].id;
  const fails = (code, sql, args = []) => assert.rejects(admin.query(sql, args), { code });
  const denied = (client, sql) => assert.rejects(client.query(sql), { code: "42501" });
  const group = await insert("insert into cribwise_groups(name,owner_id) values ('Canonical demo',$1)", [
    a,
  ]);
  const makeScope =
    "insert into cribwise_property_scopes(visibility,owner_id,group_id,policy_id) values ($1,$2,$3,$4)";
  const personal = await insert(makeScope, ["private", a, null, null]);
  const other = await insert(makeScope, ["private", b, null, null]);
  const shared = await insert(makeScope, ["group_shared", null, group, null]);
  const open = await insert(makeScope, ["public", null, null, null]);
  const locked = await insert(makeScope, ["restricted", null, null, randomUUID()]);
  const root = "insert into cribwise_properties(scope_id,level) values ($1,'building')";
  const home = await insert(root, [personal]);
  const bobHome = await insert(root, [other]);
  const groupHome = await insert(root, [shared]);
  const published = await insert(root, [open]);
  await insert(root, [locked]);
  const child =
    "insert into cribwise_properties(scope_id,level,parent_id,parent_level,physical_type) values ($1,$2,$3,$4,$5)";
  const flat = await insert(child, [personal, "dwelling", home, "building", "flat"]);
  const room = await insert(child, [personal, "room", flat, "dwelling", "room"]);
  const sibling = await insert(child, [personal, "room", flat, "dwelling", "room"]);

  await t.test("hierarchy rejects orphaned, cross-scope, self and cyclic parentage", async () => {
    await fails("23514", makeScope, ["public", a, null, null]);
    await fails("23503", child, [personal, "room", randomUUID(), "building", "room"]);
    await fails("23503", child, [other, "room", flat, "dwelling", "room"]);
    await fails("23514", child, [personal, "dwelling", null, null, "flat"]);
    await fails("23514", child, [personal, "room", room, "room", "room"]);
    await fails("23503", "update cribwise_properties set parent_id=$1 where id=$1", [room]);
    await fails("23503", "update cribwise_properties set parent_id=$1 where id=$2", [room, flat]);
    await fails("23514", "update cribwise_properties set parent_id=$1,parent_level='room' where id=$2", [
      room,
      home,
    ]);
  });

  await t.test(
    "partial identities and repeated unit labels stay distinct, registry keys retain history",
    async () => {
      const address =
        "insert into cribwise_property_addresses(scope_id,property_id,precision,locality) values ($1,$2,'locality','Leeds')";
      await insert(address, [personal, home]);
      await insert(address, [personal, flat]);
      await fails("23503", address, [personal, bobHome]);
      await fails(
        "23514",
        "insert into cribwise_property_addresses(scope_id,property_id,latitude) values ($1,$2,91)",
        [personal, home],
      );
      const identifier =
        "insert into cribwise_property_identifiers(scope_id,property_id,kind,namespace,value) values ($1,$2,$3,'demo','001')";
      await insert(identifier, [personal, room, "unit"]);
      await insert(identifier, [personal, sibling, "unit"]);
      const first = await insert(identifier, [personal, room, "registry"]);
      await fails("23505", identifier, [personal, sibling, "registry"]);
      await admin.query("update cribwise_property_identifiers set retired_at=now() where id=$1", [
        first,
      ]);
      await insert(identifier, [personal, sibling, "registry"]);
      await insert(identifier, [other, bobHome, "registry"]);
    },
  );

  const listing = await insert(`insert into cribwise_listings
    (name,area,rent,bills,weeks,commute,beds,garden,move,source,listing_url,image_url,published)
    select 'Synthetic','Area',rent,bills,weeks,commute,beds,garden,move,source,listing_url,image_url,true
    from cribwise_listings limit 1`);
  const offer = `insert into cribwise_rental_offers(scope_id,visibility,property_id,listing_id,source,price_status,amount_minor,currency,period)
    values ($1,$2,$3,$4,$5,'known',$6,'GBP','month')`;
  const publicOffer = await insert(offer, [open, "public", published, listing, "advertised", 90000]);
  const privateOffer = await insert(offer, [personal, "private", room, null, "user_reported", 80000]);
  await insert(offer, [open, "public", published, null, "advertised", 80000]);
  await insert(offer, [
    open,
    "public",
    published,
    "10100000-0000-4000-8000-000000000001",
    "advertised",
    80000,
  ]);

  await t.test("prices require compatible identities, scopes and safe minor units", async () => {
    await fails("23503", offer, [open, "public", room, listing, "advertised", 90000]);
    await fails("23503", offer, [open, "private", published, null, "advertised", 90000]);
    for (const amount of [null, -1, "9007199254740992"]) {
      await fails("23514", offer, [personal, "private", room, null, "advertised", amount]);
    }
  });

  const source = await insert(
    `insert into cribwise_evidence_sources(scope_id,visibility,source_type,source_reference,origin)
    values ($1,'private','listing','fixture','user_private')`,
    [personal],
  );
  const evidence = `insert into cribwise_evidence_records(scope_id,property_id,source_id,id,revision,previous_revision,
      claim_key,original,normalised,retrieved_at,processing_version)
    values ($1,$2,$3,$4,$5,nullif($5::integer-1,0),'floor_area','"raw"','{"status":"unknown"}',now(),'v1')`;
  const record = randomUUID();
  await insert(evidence, [personal, room, source, record, 1]);
  await insert(evidence, [personal, room, source, record, 2]);

  await t.test("observations and match decisions pin valid targets and evidence revisions", async () => {
    await fails("23505", evidence, [personal, room, source, record, 1]);
    await fails("23503", evidence, [personal, room, source, record, 4]);
    await fails("23503", evidence, [personal, sibling, source, record, 3]);
    await fails("23503", evidence, [other, bobHome, source, randomUUID(), 1]);
    const observation = `insert into cribwise_property_observations(scope_id,property_id,attribute_key,evidence_id,evidence_revision)
      values ($1,$2,'floor_area',$3,$4)`;
    await insert(observation, [personal, room, record, 1]);
    await fails("23503", observation, [personal, sibling, record, 1]);
    await fails("23503", observation, [personal, room, record, 3]);
    const decision = `insert into cribwise_property_match_decisions(scope_id,level,subject_id,candidate_id,decision,reason,evidence_id,evidence_revision)
      values ($1,'room',$2,$3,'rejected','Different rooms',$4,2)`;
    await insert(decision, [personal, room, sibling, record]);
    await fails("23514", decision, [personal, room, room, record]);
    await fails("23503", decision, [personal, room, flat, record]);
  });

  await t.test("evidence links cannot cross scopes or supersede themselves", async () => {
    const otherSource = await insert(
      `insert into cribwise_evidence_sources(scope_id,visibility,source_type,source_reference,origin)
      values ($1,'private','personal','other-fixture','user_private')`,
      [other],
    );
    const otherRecord = await insert(evidence, [other, bobHome, otherSource, randomUUID(), 1]);
    const link = `insert into cribwise_evidence_links(scope_id,record_id,revision,relation,related_id,related_revision)
      values ($1,$2,2,'supersedes',$3,$4)`;
    await fails("23503", link, [personal, record, otherRecord, 1]);
    await fails("23514", link, [personal, record, record, 2]);
    await admin.query(link, [personal, record, record, 1]);
  });

  await t.test("insights require a pinned same-scope support link at commit", async () => {
    const insight = `insert into cribwise_derived_intelligence(scope_id,property_id,kind,summary,generated_at,
      derivation_version,primary_evidence_id,primary_revision) values ($1,$2,'calculation','Test',now(),'v1',$3,2)`;
    await fails("23503", insight, [personal, room, record]);
    await admin.query("begin");
    try {
      const item = await insert(insight, [personal, room, record]);
      await admin.query("savepoint cross_scope");
      await fails(
        "23503",
        "insert into cribwise_insight_evidence(scope_id,insight_id,evidence_id,evidence_revision) values ($1,$2,$3,2)",
        [other, item, record],
      );
      await admin.query("rollback to cross_scope");
      await admin.query(
        "insert into cribwise_insight_evidence(scope_id,insight_id,evidence_id,evidence_revision) values ($1,$2,$3,2)",
        [personal, item, record],
      );
      await admin.query("commit");
    } catch (error) {
      await admin.query("rollback");
      throw error;
    }
  });

  async function visible(client, table, ids) {
    const result = await client.query("select id from cribwise_" + table);
    assert.deepEqual(result.rows.map((row) => row.id).sort(), [...ids].sort());
  }
  await t.test("flag defaults off and clients cannot enable it", async () => {
    for (const client of [anon, alice, bob]) {
      await visible(client, "properties", []);
      await visible(client, "rental_offers", []);
      await denied(client, "update cribwise_property_features set enabled=true");
    }
    await admin.query("update cribwise_property_features set enabled=true");
  });

  await t.test("switching off immediately hides existing scopes, homes and offers on open sessions", async () => {
    await visible(anon, "property_scopes", [open]);
    await visible(alice, "property_scopes", [open, personal, shared]);
    await visible(bob, "property_scopes", [open, other]);
    await visible(alice, "rental_offers", [privateOffer, publicOffer]);
    await admin.query("update cribwise_property_features set enabled=false");
    try {
      for (const client of [anon, alice, bob]) {
        await visible(client, "property_scopes", []);
        await visible(client, "properties", []);
        await visible(client, "rental_offers", []);
        // Legacy catalogue availability is independent of the canonical feature.
        const result = await client.query("select id from cribwise_listings where id=$1", [listing]);
        assert.equal(result.rowCount, 1);
      }
    } finally {
      await admin.query("update cribwise_property_features set enabled=true");
    }
    await visible(alice, "rental_offers", [privateOffer, publicOffer]);
  });

  await propertyDiscussions(t,{admin,alice,bob,anon,a,b,group,groupHome,home,room,published,open,child,insert,publicOffer,privateOffer,listing});
  await t.test("expired public offers stay in history but disappear from client reads", async () => {
    const expired = await insert(
      `insert into cribwise_rental_offers(scope_id,visibility,property_id,listing_id,source,created_at,valid_until)
       values ($1,'public',$2,$3,'advertised',now()-interval '2 days',now()-interval '1 day')`,
      [open, published, listing],
    );
    await visible(anon, "rental_offers", [publicOffer]);
    await visible(alice, "rental_offers", [privateOffer, publicOffer]);
    const history = await admin.query("select id from cribwise_rental_offers where id=$1", [expired]);
    assert.equal(history.rowCount, 1);
  });

  await t.test(
    "owner, anonymous, restricted and group boundaries remain separate when enabled",
    async () => {
      await visible(anon, "properties", [published]);
      await visible(alice, "properties", [published, groupHome, home, flat, room, sibling]);
      await visible(bob, "properties", [published, bobHome]);
      await admin.query(
        "insert into cribwise_group_members(group_id,user_id,role) values ($1,$2,'member')",
        [group, b],
      );
      await visible(bob, "properties", [published, bobHome, groupHome]);
      await admin.query("delete from cribwise_group_members where group_id=$1 and user_id=$2", [
        group,
        b,
      ]);
      await visible(bob, "properties", [published, bobHome]);
      await visible(anon, "rental_offers", [publicOffer]);
      await visible(alice, "rental_offers", [privateOffer, publicOffer]);
      await visible(bob, "rental_offers", [publicOffer]);
      await admin.query("update cribwise_listings set published=false where id=$1", [listing]);
      await visible(anon, "rental_offers", []);
      await visible(alice, "rental_offers", [privateOffer]);
    },
  );

  await t.test(
    "no client raw records, principal columns or writes even with feature enabled",
    async () => {
      const writes = await admin.query(`
      select relname from pg_class
      where relnamespace='public'::regnamespace and relkind='r' and relname like 'cribwise_%'
        and relname not in ('cribwise_groups','cribwise_group_members','cribwise_group_invites',
          'cribwise_group_comparisons','cribwise_group_member_preferences','cribwise_group_private_inputs',
          'cribwise_group_requirements','cribwise_group_requirement_votes','cribwise_group_votes',
          'cribwise_group_allocations','cribwise_group_allocation_votes','cribwise_group_shortlists',
          'cribwise_group_discussions','cribwise_group_viewings','cribwise_group_viewing_responses',
          'cribwise_ai_conversations','cribwise_tenancy_documents','cribwise_group_profiles','cribwise_listings',
          'cribwise_group_decision_snapshots','cribwise_group_viewing_reminders',
          'cribwise_group_viewing_observations','cribwise_group_outcome_feedback',
          'cribwise_library','cribwise_housing_profiles',
          'cribwise_housing_profile_versions','cribwise_housing_feedback_events',
          'cribwise_housing_intents','cribwise_property_watches',
          'cribwise_property_status_reports','cribwise_property_status_moderation',
          'cribwise_pulse_seen','cribwise_pulse_feedback',
          'cribwise_property_events','cribwise_group_property_shares')
        and (has_table_privilege('anon',oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          or has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))`);
      assert.deepEqual(writes.rows, []);
      for (const client of [anon, alice, bob]) {
        await denied(client, "select owner_id from cribwise_property_scopes");
        await denied(client, "select listing_id from cribwise_rental_offers");
        for (const name of [
          "property_addresses",
          "property_identifiers",
          "evidence_sources",
          "evidence_records",
          "evidence_links",
          "property_observations",
          "property_match_decisions",
          "derived_intelligence",
          "insight_evidence",
        ]) {
          await denied(client, "select * from cribwise_" + name);
        }
        await denied(client, "insert into cribwise_properties default values");
        await denied(client, "delete from cribwise_properties");
      }
    },
  );

  await passportDatabase(t,{admin,alice,bob,anon,room,published,groupHome,open,group,a,b,record});
  await deduplication(t, { admin, connect, alice, anon, personal, room, sibling, record, bobHome, flat, home, published });

  await energyTariffs(t, admin, alice, anon);
  await providerDatabase(t, {admin, alice, anon, bob, personal, room, flat, connect});
  await enrichmentJobs(t, { admin, connect, alice, anon, personal, room, sibling, bobHome });
  await proactiveIntelligence(t, { admin, alice, bob, anon, personal, published, a });
  await commercialTests(t, { admin, alice, bob, anon, a, b });

  await t.test("account cleanup removes the private graph without deleting the catalogue", async () => {
    await admin.query("delete from auth.users where id=$1", [a]);
    assert.equal((await admin.query("select id from cribwise_jobs.queue where scope_id=$1", [personal])).rowCount, 0);
    assert.equal(
      (await admin.query("select 1 from cribwise_evidence_records where id=$1", [record])).rowCount,
      0,
    );
    assert.equal(
      (await admin.query("select 1 from cribwise_listings where id=$1", [listing])).rowCount,
      1,
    );
    await visible(bob, "properties", [published, bobHome]);
  });
}
