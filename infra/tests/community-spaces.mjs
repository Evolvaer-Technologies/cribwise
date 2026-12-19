import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function communitySpaces(t, { admin, anon, owner, member, a, b }) {
  const call = async (client, fn, request) =>
    (await client.query("select public.cribwise_community_" + fn + "($1) as result", [request])).rows[0]
      .result;
  const preference = (client, expectedUser, space, field, value) =>
    call(client, "preference", { space, field, value, expectedUser });
  const read = (client, query) => call(client, "read", query);
  const directory = (client) => read(client, { tab: "Directory" });
  const write = (client, data) => call(client, "write", data);
  const create = (space, body, extras = {}) => write(owner, { op: "create", body, space, ...extras });
  const ids = async (client, query) => (await read(client, query)).items.map((x) => x.id);

  await t.test(
    "community directory enforces location identity, valid levels and coarse districts",
    async () => {
      const preview = JSON.parse(
        readFileSync(new URL("../../apps/web/app/community/preview.json", import.meta.url), "utf8"),
      );
      const publicRows = (await directory(anon)).map(({ slug, name, kind, parent }) => ({
        slug,
        name,
        kind,
        parent,
      }));
      const sorted = (rows) => rows.sort((a, b) => a.slug.localeCompare(b.slug));
      assert.deepEqual(sorted(publicRows), sorted(preview));
      const insert = "insert into kw_community.spaces values ($1,$2,$3,$4)";
      for (const row of [
        ["repeat", "  fALLOWfield  ", "neighbourhood", "manchester"],
        ["duplicate", "Moss   Side", "neighbourhood", "manchester"],
        ["same-city", "manchester", "town", "greater-manchester"],
        ["code", "M14", "district", "england"],
      ])
        await assert.rejects(admin.query(insert, row), { code: "23505" });
      await assert.rejects(admin.query(insert, ["exact", "M14 6AB", "district", "manchester"]), {
        code: "23514",
      });
      await assert.rejects(
        admin.query(insert, ["invalid", "Neighbourhood", "neighbourhood", "england"]),
      );
      await assert.rejects(admin.query(insert, ["bad", "City", "city", "deposits"]));
      await assert.rejects(owner.query(insert, ["forged", "Place", "town", "england"]), {
        code: "42501",
      });
      await admin.query(insert, ["other-moss-side", "Moss Side", "neighbourhood", "leeds"]);
      assert.equal((await directory(anon)).filter((row) => row.name === "Moss Side").length, 2);
    },
  );
  await t.test("subscriptions are explicit, private and scoped to the session", async () => {
    await assert.rejects(preference(anon, a, "leeds", "joined", true), { code: "42501" });
    await assert.rejects(preference(member, a, "leeds", "joined", true));
    await assert.rejects(preference(owner, a, "invalid", "joined", true));
    await assert.rejects(preference(owner, a, "leeds", "notifications", "all"));
    await assert.rejects(
      call(owner, "preference", {
        space: "leeds",
        field: "joined",
        value: true,
        expectedUser: a,
        postcode: "LS6 1AA",
      }),
    );
    await assert.rejects(read(anon, { following: true }));
    assert.deepEqual(await ids(member, { following: true }), []);
    await preference(owner, a, "manchester", "following", true);
    await preference(owner, a, "manchester", "following", true);
    await preference(owner, a, "fallowfield", "following", true);
    await preference(owner, a, "ls6", "following", true);
    await preference(owner, a, "manchester", "notifications", "digest");
    await assert.rejects(preference(owner, a, "manchester", "notifications", "invalid"));
    assert.equal((await directory(owner)).filter((row) => row.following).length, 3);
    for (const viewer of [anon, member]) {
      const result = await directory(viewer);
      assert.ok(result.every((s) => !s.joined && !s.following && s.notifications === "off"));
      assert.ok(!JSON.stringify(result).includes(a));
      assert.deepEqual(Object.keys(result[0]).sort(), [
        "following",
        "joined",
        "kind",
        "name",
        "notifications",
        "parent",
        "slug",
      ]);
    }
    assert.equal((await directory(owner)).find((s) => s.slug === "manchester").notifications, "digest");
    await assert.rejects(create("manchester", "Following alone"));
  });
  await t.test(
    "local and topic filters respect hierarchy, overlapping follows and private groups",
    async () => {
      for (const slug of ["fallowfield", "ls6", "m14", "deposits", "leeds"])
        await preference(owner, a, slug, "joined", true);
      const local = await create("fallowfield", "Local", { category: "Deposits" });
      const district = await create("ls6", "District");
      const other = await create("m14", "M14");
      const topic = await create("deposits", "Topic");
      const draft = await create("leeds", "secret draft", { draft: true });
      const groupId = randomUUID();
      await admin.query("insert into cribwise_groups(id,name,owner_id) values($1,'Scope test',$2)", [
        groupId,
        a,
      ]);
      await create(undefined, "private group", { groupId, category: "Deposits" });
      await assert.rejects(create("leeds", "group leak", { groupId }));
      await assert.rejects(read(owner, { space: "leeds", groupId }));
      await assert.rejects(read(owner, { space: "unknown" }));
      await assert.rejects(read(owner, { space: "ls6", following: true }));
      assert.deepEqual(await ids(anon, { space: "manchester" }), [local]);
      assert.deepEqual(await ids(anon, { space: "manchester", descendants: false }), []);
      assert.deepEqual(await ids(anon, { space: "greater-manchester" }), [other, local]);
      assert.deepEqual(await ids(anon, { space: "england" }), [other, district, local]);
      assert.deepEqual(await ids(anon, { space: "deposits" }), [topic, local]);
      assert.deepEqual(await ids(owner, { following: true }), [district, local]);
      assert.deepEqual(await ids(member, { following: true }), []);
      await write(member, { op: "create", postId: local, body: "Visitor reply" });
      assert.equal((await read(anon, { tab: "Thread", id: local })).items[0].space, "fallowfield");
      await assert.rejects(write(member, { op: "create", postId: local, space: "ls6", body: "Spoof" }));
      await preference(owner, a, "leeds", "joined", false);
      await assert.rejects(write(owner, { op: "publish", id: draft, revision: 1 }));
      await write(owner, { op: "delete", id: local, revision: 1 });
      assert.deepEqual(await ids(anon, { space: "manchester" }), []);
      assert.deepEqual(await ids(member, { tab: "Thread", id: local }), []);
      await preference(owner, a, "manchester", "following", false);
      await preference(owner, a, "fallowfield", "following", false);
      assert.deepEqual(await ids(owner, { following: true }), [district]);
      const areas = await directory(owner);
      assert.equal(areas.find((s) => s.slug === "manchester").notifications, "off");
      assert.equal(areas.find((s) => s.slug === "fallowfield").joined, true);
      await admin.query("delete from cribwise_groups where id=$1", [groupId]);
    },
  );
}
