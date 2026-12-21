import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { enqueue, runBatch, jobTypes, PermanentFailure } from "../workers/enrichment.mjs";
import {
  notificationEmailHandlers,
  publishProactiveEvent,
  runNotificationEmailBatch,
} from "../workers/proactive-intelligence.mjs";

export async function enrichmentJobs(
  t,
  { admin, connect, alice, anon, personal, room, sibling, bobHome },
) {
  await admin.query("delete from cribwise_jobs.queue");
  const peer = await connect();
  const job = (type = jobTypes[0]) => ({
    type,
    scopeId: personal,
    propertyId: room,
    version: "test.1",
    key: randomUUID(),
  });
  const read = async (id) =>
    (await admin.query("select * from cribwise_jobs.queue where id=$1", [id])).rows[0];
  const claim = async (db, limit = 1) =>
    (await db.query("select * from cribwise_jobs.claim($1,$2)", [jobTypes, limit])).rows;
  const settle = async (row, outcome = "success") =>
    (
      await admin.query("select cribwise_jobs.settle($1,$2,$3) as state", [
        row.id,
        row.lease_token,
        outcome,
      ])
    ).rows[0].state;
  const due = (id) =>
    admin.query("update cribwise_jobs.queue set scheduled_at=now()-interval '1 second' where id=$1", [
      id,
    ]);
  const expire = (id) =>
    admin.query("update cribwise_jobs.queue set lease_until=now()-interval '1 second' where id=$1", [
      id,
    ]);
  const effects = new Map();
  const proactiveEventData = {
    version: "kw1601.1",
    idempotencyKey: randomUUID(),
    category: "location",
    subjectType: "location",
    subjectId: randomUUID(),
    ownerId: null,
    groupId: null,
    propertyId: null,
    previousVersion: null,
    currentVersion: "fixture-1",
    changedFields: ["location_created"],
    occurredAt: new Date().toISOString(),
    provenance: {
      sourceType: "provider",
      sourceId: null,
      sourceRevision: "fixture-1",
      verification: "unverified",
      observedAt: null,
      validUntil: null,
    },
    changes: { kind: "area", canonicalKey: "fixture-area" },
  };
  let proactiveEvent;
  const once = async (input) => {
    assert.equal(input.lease_token, undefined);
    if (!effects.has(input.jobId)) effects.set(input.jobId, input.type);
  };
  await t.test("job inventory is exact and isolated from account fixtures", async () => {
    assert.deepEqual(jobTypes, [
      "resolve_property_identity",
      "refresh_official_records",
      "refresh_location",
      "process_community_observation",
      "recalculate_derived_intelligence",
      "invalidate_insights",
      "process_intelligence_event",
      "deliver_notification_email",
    ]);
    await admin.query("delete from cribwise_jobs.queue");
    proactiveEvent = await publishProactiveEvent(admin, proactiveEventData);
    assert.equal((await admin.query(
      "select 1 from cribwise_jobs.queue where event_id=$1",
      [proactiveEvent],
    )).rowCount, 1);
  });
  await t.test(
    "a worker with execute grants can run one batch without table or enqueue rights",
    async () => {
      await admin.query("begin");
      try {
        await enqueue(admin, job());
        // Borrow a server role in this rollback-only test with no permanent grants.
        await admin.query("grant usage on schema cribwise_jobs to service_role");
        await admin.query(
          "grant execute on function cribwise_jobs.claim, cribwise_jobs.settle to service_role",
        );
        await admin.query("set local role service_role");
        const privileges = await admin.query(`select
        has_table_privilege(current_user,'cribwise_jobs.queue','select,insert,update,delete') as direct,
        has_function_privilege(current_user,'cribwise_jobs.enqueue(text,uuid,uuid,uuid,text,uuid,integer,timestamptz,integer,integer)','execute') as producer`);
        assert.deepEqual(privileges.rows, [{ direct: false, producer: false }]);
        assert.deepEqual(await runBatch(admin, { [jobTypes[0]]: async () => {} }), ["succeeded"]);
      } finally {
        await admin.query("rollback");
      }
    },
  );
  await t.test("only authorised queue routines are accessible and targets are scope bound", async () => {
    for (const client of [anon, alice]) {
      await assert.rejects(enqueue(client, job()), { code: "42501" });
      await assert.rejects(claim(client), { code: "42501" });
      await assert.rejects(client.query("select * from cribwise_jobs.queue"), { code: "42501" });
      await assert.rejects(client.query("select cribwise_jobs.settle(null,null,'success')"), {
        code: "42501",
      });
    }
    const observationId = (
      await admin.query("select id from cribwise_property_observations where property_id=$1 limit 1", [
        room,
      ])
    ).rows[0].id;
    await assert.rejects(enqueue(admin, { ...job(), propertyId: bobHome }), { code: "23503" });
    await assert.rejects(enqueue(admin, { ...job(jobTypes[3]), propertyId: sibling, observationId }), {
      code: "23503",
    });
    await assert.rejects(enqueue(admin, job("unknown")), { code: "23514" });
    await assert.rejects(enqueue(admin, { ...job(), maxAttempts: 0 }), { code: "23514" });
    await assert.rejects(claim(admin, 5), /Invalid claim/);
    await assert.rejects(
      runBatch(admin, { [jobTypes[0]]: once }, { timeoutMs: 30000 }),
      /configuration/,
    );
    assert.deepEqual(await runBatch(admin, {}), []);
    for (const type of jobTypes) {
      if (type === "deliver_notification_email") continue;
      await enqueue(admin, {
        ...job(type),
        observationId: type === jobTypes[3] ? observationId : null,
        ...(type === "process_intelligence_event" ? { eventId: proactiveEvent } : {}),
      });
    }
    const handlers = Object.fromEntries(jobTypes.map((type) => [type, once]));
    assert.deepEqual(await runBatch(admin, handlers, { concurrency: 4 }), Array(4).fill("succeeded"));
    assert.deepEqual(await runBatch(admin, handlers, { concurrency: 4 }), Array(3).fill("succeeded"));
    assert.deepEqual(new Set(effects.values()), new Set(jobTypes.filter(
      (type) => type !== "deliver_notification_email",
    )));
  });
  await t.test("duplicate enqueue is atomic and schedule and priority survive replay", async () => {
    const input = { ...job(), schedule: new Date(Date.now() + 3600000), priority: 100 };
    const [a, b] = await Promise.all([enqueue(admin, input), enqueue(peer, input)]);
    assert.equal(a, b);
    await assert.rejects(enqueue(admin, { ...input, propertyId: sibling }), /key conflict/);
    const low = await enqueue(admin, { ...job(), priority: 1 });
    const high = await enqueue(admin, { ...job(), priority: 99 });
    const [first] = await claim(admin);
    assert.equal(first.id, high);
    assert.equal(await settle(first), "succeeded");
    const [second] = await claim(admin);
    assert.equal(second.id, low);
    await settle(second);
    assert.deepEqual(await claim(admin), []);
    assert.equal(await enqueue(admin, { ...input, schedule: new Date() }), a);
    assert.deepEqual(await claim(admin), []);
  });
  await t.test("overlapping claims respect four global slots and never share a job", async () => {
    for (let i = 0; i < 6; i++) await enqueue(admin, job());
    const batch = (await Promise.all([claim(peer, 3), claim(admin, 3)])).flat();
    assert.equal(batch.length, 4);
    assert.equal(new Set(batch.map((x) => x.id)).size, 4);
    assert.deepEqual(await claim(peer), []);
    for (const row of batch) await settle(row);
    for (const row of await claim(admin, 4)) await settle(row);
  });
  await t.test("expired lease after an effect retries once and rejects the stale token", async () => {
    const input = job();
    const id = await enqueue(admin, input);
    const [old] = await claim(admin);
    const count = effects.size;
    await once({ jobId: id, type: input.type });
    await expire(id);
    assert.equal(await settle(old), "lost");
    assert.deepEqual(await claim(peer), []);
    assert.equal((await read(id)).failure_code, "lease_expired");
    await due(id);
    const [fresh] = await claim(peer);
    assert.notEqual(old.lease_token, fresh.lease_token);
    assert.equal(await settle(old), "lost");
    await once({ jobId: fresh.id, type: fresh.job_type });
    assert.equal(await settle(fresh), "succeeded");
    assert.equal(effects.size, count + 1);
    assert.equal(await enqueue(admin, input), id);
    assert.deepEqual(await claim(admin), []);
    const last = await enqueue(admin, { ...job(), maxAttempts: 1 });
    await claim(peer);
    await expire(last);
    await claim(admin);
    assert.equal((await read(last)).status, "failed");
  });
  await t.test(
    "retry backoff doubles, arbitrary failures are sanitised and attempts terminate",
    async () => {
      const id = await enqueue(admin, { ...job(), maxAttempts: 3 });
      const run = () =>
        runBatch(peer, {
          [jobTypes[0]]: async () => {
            throw Error("private synthetic value");
          },
        });
      for (const seconds of [10, 20]) {
        assert.deepEqual(await run(), ["retry"]);
        const row = await read(id);
        assert.equal(row.failure_code, "transient");
        assert.ok(Math.abs(row.scheduled_at - row.updated_at - seconds * 1000) < 100);
        assert.ok(!JSON.stringify(row).includes("private synthetic value"));
        assert.deepEqual(await run(), []);
        await due(id);
      }
      assert.deepEqual(await run(), ["failed"]);
      assert.equal((await read(id)).attempts, 3);
      const permanent = await enqueue(admin, job());
      assert.deepEqual(
        await runBatch(peer, {
          [jobTypes[0]]: () => {
            throw new PermanentFailure("private");
          },
        }),
        ["failed"],
      );
      assert.equal((await read(permanent)).failure_code, "permanent");
    },
  );
  await t.test("timeout cancels synthetic work and late results cannot settle twice", async () => {
    const id = await enqueue(admin, { ...job(), maxAttempts: 1 });
    let aborted = false;
    const slow = (_, signal) =>
      new Promise((resolve) =>
        signal.addEventListener("abort", () => {
          aborted = true;
          resolve();
        }),
      );
    assert.deepEqual(await runBatch(admin, { [jobTypes[0]]: slow }, { timeoutMs: 150 }), ["failed"]);
    assert.ok(aborted);
    assert.equal((await read(id)).failure_code, "timeout");
  });

  await t.test("lost settlement acknowledgement leaves the committed result authoritative", async () => {
    const id = await enqueue(admin, job());
    const uncertain = {
      async query(sql, args) {
        const result = await peer.query(sql, args);
        if (sql.includes("settle")) throw Error("synthetic connection loss");
        return result;
      },
    };
    assert.deepEqual(await runBatch(uncertain, { [jobTypes[0]]: once }), ["unconfirmed"]);
    assert.equal((await read(id)).status, "succeeded");
    assert.deepEqual(await runBatch(admin, { [jobTypes[0]]: once }), []);
  });
}
