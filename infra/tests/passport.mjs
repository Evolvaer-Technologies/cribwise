import { runnerImport } from "vite";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function passportDatabase(
  t,
  { admin, alice, bob, anon, room, published, groupHome, open, group, a, b, record },
) {
  const { module: contracts } = await runnerImport("./packages/contracts/property-passport.ts", {
    configFile: false,
    envDir: false,
  });
  const call = async (client, id, section = "passport", field = "", note = "") =>
    (
      await client.query("select public.cribwise_passport($1,$2,0,10,$3,$4) as result", [
        id,
        section,
        field,
        note,
      ])
    ).rows[0].result;
  await t.test("passport gate, RLS and group removal apply to every read", async () => {
    for (const client of [anon, bob]) assert.equal(await call(client, room), null);
    assert.equal((await call(alice, room)).identity.id, room);
    assert.equal((await call(alice, groupHome)).identity.id, groupHome);
    await admin.query(
      "insert into cribwise_group_members(group_id,user_id,role) values ($1,$2,'member')",
      [group, b],
    );
    assert.equal((await call(bob, groupHome)).identity.id, groupHome);
    await admin.query("delete from cribwise_group_members where group_id=$1 and user_id=$2", [group, b]);
    assert.equal(await call(bob, groupHome), null);
    await admin.query("update cribwise_property_features set enabled=false");
    assert.equal(await call(anon, published), null);
    await admin.query("update cribwise_property_features set enabled=true");
    assert.equal(await call(anon, randomUUID()), null);
  });
  await t.test(
    "public releases pin revisions and never include source secrets or withdrawn contributions",
    async () => {
      const source = randomUUID(),
        ev = randomUUID();
      await admin.query(
        "insert into cribwise_evidence_sources(id,scope_id,visibility,source_type,source_reference,origin) values ($1,$2,'public','official','secret URL','official_source')",
        [source, open],
      );
      await admin.query(
        `insert into cribwise_evidence_records(scope_id,property_id,source_id,id,claim_key,original,normalised,retrieved_at,processing_version,target_match,verification)
 values($1,$2,$3,$4,'epc','"secret raw"','{"status":"known","value":"C","original":"secret original"}',now(),'1','confirmed','disputed')`,
        [open, published, source, ev],
      );
      await admin.query(
        "insert into cribwise_property_observations(scope_id,property_id,attribute_key,evidence_id,evidence_revision) values ($1,$2,'epc',$3,1)",
        [open, published, ev],
      );
      assert.deepEqual((await call(anon, published)).facts, []);
      await admin.query(
        "insert into private.cribwise_passport_releases(evidence_id,revision) values ($1,1)",
        [ev],
      );
      const result = await call(anon, published);
      contracts.PassportFactSchema.parse(result.facts[0]);
      contracts.PassportIdentitySchema.parse(result.identity);
      assert.equal(result.facts[0].value, "C");
      assert.equal(result.facts[0].verification, "disputed");
      assert.equal(result.history[0].id, ev);
      assert.ok(!JSON.stringify(result).includes("secret"));
      assert.deepEqual(result.offers, []);
      await admin.query(
        `insert into cribwise_evidence_records(scope_id,property_id,source_id,id,revision,previous_revision,claim_key,original,normalised,retrieved_at,processing_version,target_match,verification)
 values($1,$2,$3,$4,2,1,'epc','"secret raw"','{"status":"unknown"}',now(),'1','confirmed','withdrawn')`,
        [open, published, source, ev],
      );
      for (const section of ["passport", "history", "evidence"])
        assert.deepEqual((await call(anon, published, section)).facts, []);
    },
  );
  await t.test("stale dependencies and invalidated insights cannot be served", async () => {
    await admin.query("begin");
    await admin.query("select set_config('request.jwt.claim.sub',$1,true)", [a]);
    try {
      await admin.query("update cribwise_evidence_records set target_match='confirmed' where id=$1", [
        record,
      ]);
      const read = async (section = "passport") => {
        await admin.query("set local role authenticated");
        const data = await call(admin, room, section);
        await admin.query("reset role");
        return data;
      };
      const data = await read();
      contracts.PassportOfferSchema.parse(data.offers[0]);
      contracts.PassportInsightSchema.parse(data.insights[0]);
      assert.equal(data.insights.length, 1);
      assert.equal(data.offers.length, 1);
      await admin.query(
        "update cribwise_derived_intelligence set invalidated_at=now() where property_id=$1",
        [room],
      );
      assert.deepEqual((await read()).insights, []);
      await admin.query(
        "update cribwise_derived_intelligence set invalidated_at=null where property_id=$1",
        [room],
      );
      await admin.query(
        "update cribwise_evidence_records set valid_from=now()-interval '2 days',valid_until=now()-interval '1 day' where id=$1",
        [record],
      );
      const expired = await read("evidence");
      assert.equal(expired.facts[0].freshness, "stale");
      assert.deepEqual((await read()).insights, []);
    } finally {
      await admin.query("rollback");
    }
  });
  await t.test("corrections are private, authorised, bounded and rate limited", async () => {
    const submit = (client, id) => call(client, id, "corrections", "epc", "Check certificate");
    await assert.rejects(submit(anon, published), /Invalid correction/);
    assert.equal(await submit(bob, room), null);
    for (let i = 0; i < 5; i++) assert.equal((await submit(alice, room)).status, "pending");
    assert.deepEqual(await submit(alice, room), { limited: true });
    await assert.rejects(alice.query("select * from private.cribwise_property_corrections"), {
      code: "42501",
    });
    assert.equal(
      (
        await admin.query("select id from private.cribwise_property_corrections where submitted_by=$1", [
          a,
        ])
      ).rowCount,
      5,
    );
  });
}
