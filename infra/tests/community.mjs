import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function communityTests(t, { admin, anon, owner, member, outsider, a, b, c }) {
  const call = (client, name, data) =>
    client
      .query("select public.cribwise_community_" + name + "($1) as result", [data])
      .then((r) => r.rows[0].result);
  const read = (client, query = {}) => call(client, "read", query);
  const write = (client, op, data) => call(client, "write", { op, ...data });
  const create = (client, body, data = {}) => write(client, "create", { body, ...data });
  const groupId = randomUUID();
  let id, comment, reply;
  await t.test(
    "community denies unauthenticated, anonymous-session and direct table writes",
    async () => {
      const tables = await admin.query(
        "select relname,relrowsecurity from pg_class where relnamespace='kw_community'::regnamespace and relkind='r'",
      );
      assert.equal(tables.rowCount, 50);
      for (const row of tables.rows) {
        assert.ok(row.relrowsecurity);
        for (const client of [anon, owner])
          await assert.rejects(client.query("select * from kw_community." + row.relname), {
            code: "42501",
          });
      }
      await assert.rejects(create(anon, "guest"), { code: "42501" });
      await assert.rejects(create(owner, "fake", { author: b }));
      await assert.rejects(create(owner, "stale account", { expectedUser: b }));
      await assert.rejects(create(owner, " "));
      await assert.rejects(create(owner, "", { images: ["invalid"] }));
      const photo = await create(owner, "", { images: ["/9j/AA=="] });
      assert.deepEqual(await read(anon, { tab: "Photos", id: photo }), ["/9j/AA=="]);
      await write(owner, "delete", { id: photo, revision: 1 });
      assert.equal(await read(owner, { tab: "Photos", id: photo }), null);
      await assert.rejects(create(owner, "bad", { category: "unknown" }));
      await outsider.query("begin");
      await outsider.query("select set_config('request.jwt.claims','{\"is_anonymous\":true}',true)");
      await assert.rejects(create(outsider, "anonymous account"));
      await outsider.query("rollback");
      await assert.rejects(read(anon, { tab: "Saved" }));
      await assert.rejects(read(owner, { tab: "Moderation" }));
    },
  );
  await t.test(
    "draft publication, persistent ownership, revision checks and private history",
    async () => {
      id = await create(owner, "draft secret", {
        draft: true,
        category: "Deposits",
        images: ["/9j/AA=="],
      });
      assert.equal((await read(owner)).items.length, 0);
      assert.equal((await read(member)).items.length, 0);
      assert.equal(await read(anon, { tab: "Photos", id }), null);
      assert.equal((await read(owner, { tab: "My posts" })).items[0].id, id);
      await assert.rejects(write(member, "publish", { id, revision: 1 }));
      await write(owner, "edit", { id, revision: 1, body: "A question" });
      await assert.rejects(write(owner, "publish", { id, revision: 1 }));
      await write(owner, "publish", { id, revision: 2 });
      const post = (await read(anon)).items[0];
      assert.equal(post.author, "Anonymous");
      assert.equal(post.category, "Deposits");
      assert.equal(post.body, "A question");
      assert.equal(post.mine, false);
      assert.ok(Date.parse(post.updatedAt) >= Date.parse(post.createdAt));
      assert.ok(!JSON.stringify(post).includes(a));
      assert.equal((await read(owner, { tab: "History", id }))[1].body, "draft secret");
      assert.deepEqual(await read(member, { tab: "History", id }), []);
      for (const op of ["edit", "delete", "hide", "remove"])
        await assert.rejects(write(member, op, { id, revision: 3, body: "forged" }));
    },
  );
  await t.test("comments, replies, unique reactions and account-private bookmarks", async () => {
    comment = await create(member, "Comment", { postId: id, anonymous: false });
    reply = await create(owner, "Reply", { postId: id, parentId: comment });
    await assert.rejects(create(member, "Nested", { postId: id, parentId: reply }));
    const thread = await read(anon, { tab: "Thread", id });
    assert.equal(thread.items.length, 2);
    assert.equal(thread.items[0].parentId, comment);
    assert.match(thread.items[1].author, /^Renter /);
    assert.ok(!JSON.stringify(thread).includes(b));
    for (let i = 0; i < 2; i++) await write(member, "like", { id, enabled: true });
    await write(member, "bookmark", { id, enabled: true });
    assert.equal((await read(anon)).items[0].likes, 1);
    assert.equal((await read(owner, { tab: "Saved" })).items.length, 0);
    assert.equal((await read(member, { tab: "Saved" })).items[0].liked, true);
    assert.equal((await read(anon, { tab: "Unanswered" })).items.length, 0);
    await write(member, "like", { id, enabled: false });
    assert.equal((await read(owner)).items[0].likes, 0);
  });
  await t.test(
    "reliability uses neutral category scores and never likes or disputed reports",
    async () => {
      await admin.query(
        "insert into kw_community.members(account,moderator) values($1,true) on conflict(account) do update set moderator=true",
        [c],
      );
      const before = await read(owner, { tab:"Reliability" });
      assert.equal(before.length, 0);
      await write(outsider, "reliability_event", {
        account:a,category:"General",eventType:"confirmed_observation",
        reason:"Independent confirmation reviewed",
      });
      const score = (await read(owner,{tab:"Reliability"}))[0];
      assert.equal(score.category,"General");
      assert.equal(score.score,53);
      for (let i=0;i<20;i++) await write(member,"like",{id,enabled:true});
      assert.equal((await read(owner,{tab:"Reliability"}))[0].score,53);
      await write(owner,"report",{id,category:"fabricated_observation",reason:"This needs review"});
      assert.equal((await read(owner,{tab:"Reliability"}))[0].score,53);
      const inaccurate=await write(outsider,"reliability_event",{
        account:a,category:"General",eventType:"confirmed_inaccurate",
        reason:"Moderator confirmed a factual error",
      });
      assert.equal((await read(owner,{tab:"Reliability"}))[0].score,45);
      await write(outsider,"reliability_event",{
        account:a,category:"General",eventType:"review_correction",
        correctionOf:inaccurate,reason:"Disputed report corrected",
      });
      await write(outsider,"reliability_event",{
        account:a,category:"General",eventType:"accepted_correction",
        reason:"Accepted contributor correction",
      });
      const recovered=(await read(owner,{tab:"Reliability"}))[0];
      assert.equal(recovered.score,47);
      assert.equal(recovered.category,"General");
      assert.equal((await read(member,{tab:"Reliability"})).length,0);
    },
  );
  await t.test("engagement reactions, usefulness and reminders stay private and capped", async () => {
    await write(member,"helpful",{id,enabled:true});
    await write(member,"usefulness",{id,useful:true,reason:"Clear and relevant"});
    await write(owner,"missing_information",{entryId:id,subject:"Heating included"});
    await write(owner,"reminder",{kind:"post_viewing",enabled:true});
    await write(owner,"reminder",{kind:"post_move",enabled:false});
    assert.equal((await admin.query("select count(*) from kw_community.helpful_reactions where entry_id=$1",[id])).rows[0].count,"1");
    assert.equal((await read(owner,{tab:"Impact"})).useful_reactions,1);
    assert.equal((await read(owner,{tab:"Impact"})).user_reported_usefulness,1);
    const notifications=await read(owner,{tab:"Notifications"});
    assert.ok(notifications.length<=8);
    await write(owner,"mark_notification_read",{id:notifications[0]?.id});
  });
  await t.test("community extraction jobs are idempotent and deletion cancels work", async () => {
    const tempId=await create(owner,"Temporary extraction");
    await write(owner,"permission",{
      entryId:tempId,publish:true,intelligence:true,
      purpose:"property_intelligence",policyVersion:"kw901-test",
    });
    await write(owner,"permission",{
      entryId:tempId,publish:true,intelligence:true,
      purpose:"property_intelligence",policyVersion:"kw901-test",
    });
    const count=await admin.query(
      "select count(*) from kw_community.extraction_jobs where entry_id=$1",[tempId]);
    assert.equal(count.rows[0].count,"1");
    const current=(await read(owner,{tab:"My posts"})).items.find(x=>x.id===tempId);
    await write(owner,"delete",{id:tempId,revision:current.revision});
    assert.equal((await admin.query(
      "select count(*) from kw_community.extraction_jobs where entry_id=$1 and status='cancelled'",
      [tempId])).rows[0].count,"1");
  });
  await t.test(
    "private group content never enters public lists and revocation is immediate",
    async () => {
      await admin.query("insert into cribwise_groups(id,name,owner_id) values($1,'KW801',$2)", [
        groupId,
        a,
      ]);
      await admin.query(
        "insert into cribwise_group_members(group_id,user_id,role) values($1,$2,'member')",
        [groupId, b],
      );
      const secret = await create(owner, "confidential", { groupId });
      await create(member, "private reply", { groupId, postId: secret });
      await write(member, "bookmark", { id: secret, groupId, enabled: true });
      for (const client of [owner, member, anon]) {
        assert.ok(!JSON.stringify(await read(client)).includes("confidential"));
        assert.equal((await read(client, { tab: "Thread", id: secret })).items.length, 0);
      }
      assert.equal((await read(member, { tab: "Saved", groupId })).items[0].id, secret);
      await admin.query(
        "insert into kw_community.members(account,moderator) values($1,true) on conflict(account) do update set moderator=true",
        [c],
      );
      await assert.rejects(read(outsider, { groupId }));
      await assert.rejects(write(outsider, "hide", { id: secret, groupId, revision: 1 }));
      await assert.rejects(write(outsider, "remove", { id: secret, revision: 1 }));
      await assert.rejects(read(anon, { groupId }));
      await assert.rejects(create(member, "wrong scope", { postId: secret }));
      await assert.rejects(
        create(owner, "cross thread", { groupId, postId: secret, parentId: comment }),
      );
      await admin.query("delete from cribwise_group_members where group_id=$1 and user_id=$2", [
        groupId,
        b,
      ]);
      await assert.rejects(read(member, { groupId, tab: "Saved" }));
      await assert.rejects(write(member, "like", { groupId, id: secret, enabled: true }));
      await admin.query("delete from cribwise_groups where id=$1", [groupId]);
    },
  );
  await t.test("private group invitations can be revoked and members can leave", async () => {
    const lifecycleId = randomUUID();
    await admin.query("insert into cribwise_groups(id,name,owner_id) values($1,'Lifecycle',$2)", [
      lifecycleId,
      a,
    ]);
    const invite = (
      await owner.query("select create_cribwise_group_invite($1) as token", [lifecycleId])
    ).rows[0].token;
    await member.query("select accept_cribwise_group_invite($1)", [invite]);
    let membership = await admin.query(
      "select count(*) from cribwise_group_members where group_id=$1 and user_id=$2",
      [lifecycleId, b],
    );
    assert.equal(membership.rows[0].count, "1");
    await member.query("select leave_cribwise_group($1)", [lifecycleId]);
    membership = await admin.query(
      "select count(*) from cribwise_group_members where group_id=$1 and user_id=$2",
      [lifecycleId, b],
    );
    assert.equal(membership.rows[0].count, "0");

    const revoked = (
      await owner.query("select create_cribwise_group_invite($1) as token", [lifecycleId])
    ).rows[0].token;
    await owner.query("select revoke_cribwise_group_invite($1,$2)", [lifecycleId, revoked]);
    await assert.rejects(member.query("select accept_cribwise_group_invite($1)", [revoked]), {
      code: "P0001",
    });
    await owner.query("select delete_cribwise_group($1)", [lifecycleId]);
    const deleted = await admin.query("select count(*) from cribwise_groups where id=$1", [lifecycleId]);
    assert.equal(deleted.rows[0].count, "0");
  });
  await t.test(
    "explicit moderation, parent suppression, restore, terminal removal and deletion",
    async () => {
      await write(outsider, "hide", { id, revision: 3 });
      assert.equal((await read(anon)).items.length, 0);
      assert.equal((await read(member, { tab: "Saved" })).items.length, 0);
      assert.equal((await read(owner, { tab: "Thread", id })).items.length, 0);
      assert.equal(await read(anon, { tab: "Photos", id }), null);
      assert.equal((await read(outsider, { tab: "Moderation" })).items[0].id, id);
      await assert.rejects(write(owner, "edit", { id, revision: 4, body: "reappear" }));
      await assert.rejects(write(owner, "restore", { id, revision: 4 }));
      await assert.rejects(write(member, "like", { id: reply, enabled: true }));
      await write(outsider, "restore", { id, revision: 4 });
      assert.equal((await read(anon)).items[0].replies, 2);
      await write(outsider, "remove", { id: comment, revision: 1 });
      assert.equal((await read(anon, { tab: "Thread", id })).items.length, 0);
      await assert.rejects(write(outsider, "restore", { id: comment, revision: 2 }));
      await write(owner, "delete", { id, revision: 5 });
      assert.equal((await read(anon)).items.length, 0);
      await assert.rejects(write(owner, "publish", { id, revision: 6 }));
      assert.equal(
        (await admin.query("select * from kw_community.history where entry_id=$1", [id])).rowCount,
        0,
      );
      assert.equal((await admin.query("select * from kw_community.moderation")).rowCount, 3);
    },
  );
  await t.test("stable keyset pagination across new posts and identical timestamps", async () => {
    for (let i = 0; i < 4; i++) await create(owner, "Page " + i);
    await admin.query(
      "update kw_community.entries set created_at='2020-01-01' where body like 'Page %'",
    );
    const one = await read(anon, { limit: 2 });
    assert.equal(one.more, true);
    await create(member, "Newer");
    const last = one.items.at(-1);
    const two = await read(anon, { limit: 2, cursor: { at: last.createdAt, id: last.id, score: 0 } });
    assert.equal(two.more, false);
    assert.equal(new Set([...one.items, ...two.items].map((e) => e.id)).size, 4);
    assert.equal((await read(anon, { search: "PAGE 2" })).items.length, 1);
    await assert.rejects(read(anon, { limit: 41 }));
    const first = one.items[0].id;
    await write(member, "like", { id: first, enabled: true });
    assert.equal((await read(anon, { tab: "Popular" })).items[0].id, first);
    assert.equal((await read(anon, { category: "Deposits" })).items.length, 0);
    await admin.query("update kw_community.members set moderator=false where account=$1", [c]);
    await assert.rejects(write(outsider, "hide", { id: first, revision: 1 }));
  });
}
