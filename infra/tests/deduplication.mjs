import {passport} from "./property-discussions.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function deduplication(
  t,
  { admin, connect, alice, anon, personal, room, sibling, record, bobHome, flat, home, published },
) {
  const resolve = async () => (await alice.query(
    "select public.cribwise_passport($1,'identity',0,1,'','')->>'canonicalId' as id", [room]
  )).rows[0].id;
  const sql = "select private.cribwise_review_duplicate($1,$2,$3,$4,$5,$6,$7,$8) as id";
  const args = (op, prev = null, id = randomUUID(), target = sibling) => [
    id,
    op,
    room,
    target,
    record,
    2,
    "Synthetic review",
    prev,
  ];
  const run = async (params, client = admin) => (await client.query(sql, params)).rows[0].id;
  const list = async (view) => (await admin.query("select * from private.cribwise_" + view)).rows;
  const invalidated = async () =>
    (
      await admin.query(
        "select invalidated_at is not null as stale from cribwise_derived_intelligence where property_id=$1",
        [room],
      )
    ).rows;
  const originals = async () =>
    Promise.all(
      ["property_identifiers", "property_observations", "evidence_records"].map(
        async (name) =>
          (
            await admin.query(
              "select * from cribwise_" + name + " where property_id in ($1,$2) order by 1,2",
              [room, sibling],
            )
          ).rows,
      ),
    );
  const before = await originals();
  await t.test("review is administrative and cannot cross scope or level", async () => {
    for (const client of [alice, anon]) {
      await assert.rejects(run(args("queue"), client), { code: "42501" });
      for (const view of ["merge_events", "merge_history", "duplicate_queue", "property_aliases"])
        await assert.rejects(client.query("select * from private.cribwise_" + view), { code: "42501" });
    }
    for (const target of [bobHome, published, flat])
      await assert.rejects(run(args("queue", null, randomUUID(), target)), {
        code: target === flat ? "P0001" : "P0002",
      });
    const unrelated = args("queue");
    unrelated[4] = randomUUID();
    await assert.rejects(run(unrelated), /Unrelated evidence/);
    assert.deepEqual(await list("merge_history"), []);
  });
  const queue = await run(args("queue"));
  await t.test("same unit text in different namespaces cannot establish identity", async () => {
    await admin.query("begin");
    try {
      await admin.query(
        "update cribwise_property_identifiers set namespace='other' where property_id=$1 and kind='unit'",
        [sibling],
      );
      await assert.rejects(run(args("merge", queue)), /Missing unit identity/);
    } finally {
      await admin.query("rollback");
    }
  });
  const merge = args("merge", queue);
  await t.test("repeat imports collapse and stale evidence cannot authorise a merge", async () => {
    const reversed = args("queue");
    reversed[2] = sibling;
    reversed[3] = room;
    assert.equal(await run(reversed), queue);
    assert.equal((await list("duplicate_queue")).length, 1);
    const stale = [...merge];
    stale[5] = 1;
    await assert.rejects(run(stale), /no longer current/);
  });
  await t.test(
    "conflicting room labels and different dwelling parents block review approval",
    async () => {
      await admin.query("begin");
      try {
        await admin.query(
          "insert into cribwise_property_addresses(scope_id,property_id,precision,unit_identifier) values ($1,$2,'unit','002')",
          [personal, sibling],
        );
        await assert.rejects(run(merge), /Conflicting identifiers/);
      } finally {
        await admin.query("rollback");
      }
      await admin.query("begin");
      try {
        await admin.query(
          "update cribwise_properties set parent_id=$1,parent_level='building' where id=$2",
          [home, sibling],
        );
        await assert.rejects(run(merge), /hierarchy/);
      } finally {
        await admin.query("rollback");
      }
    },
  );
  await t.test("rollback restores queue, aliases and intelligence together", async () => {
    await admin.query("begin");
    try {
      await run(merge);
      assert.deepEqual(await invalidated(), [{ stale: true }]);
    } finally {
      await admin.query("rollback");
    }
    assert.deepEqual(await invalidated(), [{ stale: false }]);
    assert.deepEqual(await list("property_aliases"), []);
  });
  await t.test("concurrent identical requests commit once and competing decisions fail", async () => {
    const other = await connect();
    assert.deepEqual(await Promise.all([run(merge), run(merge, other)]), [merge[0], merge[0]]);
    await assert.rejects(run(args("merge", queue)), /transition/);
    await assert.rejects(run(args("reject", queue, merge[0])), /key reused/);
    const aliases = await list("property_aliases");
    assert.equal(aliases.length, 1);
    assert.equal(aliases[0].alias_id, room);
    assert.equal(aliases[0].canonical_id, sibling);
    assert.equal(await resolve(), sibling);
    assert.deepEqual(await passport(alice,room),await passport(alice,sibling));
    assert.equal((await passport(alice,sibling)).length,1);
    assert.deepEqual(await invalidated(), [{ stale: true }]);
    assert.deepEqual(await originals(), before);
  });
  await t.test(
    "reversal preserves originals and history, invalidates fresh results and never replays an old merge",
    async () => {
      await admin.query(
        "update cribwise_derived_intelligence set invalidated_at=null where property_id=$1",
        [room],
      );
      const reverse = args("reverse", merge[0]);
      assert.equal(await run(reverse), reverse[0]);
      assert.equal(await run(reverse), reverse[0]);
      assert.equal(await run(merge), merge[0]);
      assert.equal(await resolve(), room);
      assert.deepEqual(await list("property_aliases"), []);
      assert.deepEqual(await invalidated(), [{ stale: true }]);
      assert.deepEqual(await originals(), before);
      const next = await run(args("queue"));
      await run(args("reject", next));
      assert.deepEqual(await list("duplicate_queue"), []);
      const history = await list("merge_history");
      assert.deepEqual(history.map((x) => x.operation).sort(), [
        "merge",
        "queue",
        "queue",
        "reject",
        "reverse",
      ]);
      assert.ok(
        history.every((x) => x.evidence_id === record && x.evidence_revision === 2 && x.reviewer),
      );
    },
  );

  assert.deepEqual(await passport(alice,sibling),[]);
  await t.test("different concurrent merge keys have a single winner", async () => {
    const next = await run(args("queue"));
    const peer = await connect();
    const results = await Promise.allSettled([run(args("merge", next)), run(args("merge", next), peer)]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.match(results.find((r) => r.status === "rejected").reason.message, /transition/);
    const aliases = await list("property_aliases");
    assert.equal(aliases.length, 1);
    await run(args("reverse", aliases[0].request_id));
  });
}
