import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { runBatch } from "../workers/enrichment.mjs";
import { proactiveEventHandlers, publishProactiveEvent } from "../workers/proactive-intelligence.mjs";

const future = (days = 10) => new Date(Date.now() + days * 86400000).toISOString();
const past = (days = 10) => new Date(Date.now() - days * 86400000).toISOString();

function listingEvent({ propertyId = null, availability = "reported_available", validUntil = future(),
  occurredAt = new Date(Date.now() + 100).toISOString(), amount = 15000, area = "Monitor area" } = {}) {
  return {
    version: "kw1601.1",
    idempotencyKey: randomUUID(),
    category: "listing",
    subjectType: "listing",
    subjectId: randomUUID(),
    ownerId: null,
    groupId: null,
    propertyId,
    previousVersion: "1",
    currentVersion: "2",
    changedFields: ["price", "availability"],
    occurredAt,
    provenance: {
      sourceType: "listing",
      sourceId: randomUUID(),
      sourceRevision: "source-2",
      verification: availability === "confirmed_available" ? "confirmed" : "unverified",
      observedAt: occurredAt,
      validUntil,
    },
    changes: {
      previousAmountMinor: amount - 1000,
      currentAmountMinor: amount,
      currency: "GBP",
      period: "week",
      area,
      beds: 2,
      source: "fixture",
      published: true,
      previousAvailability: "reported_available",
      currentAvailability: availability,
      validUntil,
    },
  };
}

async function alerts(client) {
  const { rows } = await client.query("select public.list_cribwise_monitor_alerts(100) as alerts");
  return rows[0].alerts;
}

export async function proactiveIntelligence(t, { admin, alice, bob, anon, personal, published, a }) {
  await t.test("subscriptions enforce ownership, status controls and private defaults", async () => {
    const sub = (await alice.query(
      "select public.create_cribwise_monitor_subscription('property',$1) as id",
      [published],
    )).rows[0].id;
    await assert.rejects(bob.query(
      "select public.create_cribwise_monitor_subscription('property',$1)",
      [personal],
    ), /Subscription target unavailable/);
    await assert.rejects(anon.query(
      "select public.create_cribwise_monitor_subscription('property',$1)",
      [published],
    ), { code: "42501" });
    await assert.rejects(alice.query("select * from cribwise_monitoring.events"), { code: "42501" });
    await alice.query("select public.set_cribwise_monitor_subscription($1,'paused')", [sub]);
    assert.equal((await alice.query("select public.list_cribwise_monitor_subscriptions() as items"))
      .rows[0].items.find((item) => item.id === sub).status, "paused");
    const pausedEvent = await publishProactiveEvent(admin, listingEvent({ propertyId: published }));
    assert.ok(pausedEvent);
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    assert.equal((await alerts(alice)).some((item) => item.subscription_id === sub), false);
    await alice.query("select public.set_cribwise_monitor_subscription($1,'active')", [sub]);
    await alice.query("select public.delete_cribwise_monitor_subscription($1)", [sub]);
    await assert.rejects(alice.query("select public.set_cribwise_monitor_subscription($1,'active')", [sub]),
      /Subscription unavailable/);
  });

  await t.test("outbox publication is versioned, idempotent and transactionally queued", async () => {
    const event = listingEvent({ propertyId: published });
    const first = await publishProactiveEvent(admin, event);
    assert.equal(await publishProactiveEvent(admin, event), first);
    assert.equal((await admin.query(
      "select count(*)::int as n from cribwise_jobs.queue where event_id=$1",
      [first],
    )).rows[0].n, 1);
    await assert.rejects(publishProactiveEvent(admin, {
      ...event,
      changes: { ...event.changes, currentAmountMinor: 19000 },
    }), /idempotency conflict/);
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
  });

  await t.test("property and search alerts preserve provenance and reject stale availability claims", async () => {
    const propertySub = (await alice.query(
      "select public.create_cribwise_monitor_subscription('property',$1) as id",
      [published],
    )).rows[0].id;
    const searchSub = (await alice.query(
      `select public.create_cribwise_monitor_subscription(
        'search',null,null,null,$1::jsonb) as id`,
      [JSON.stringify({
        area: "Monitor area",
        maxRentMinor: 20000,
        currency: "GBP",
        period: "week",
        beds: 2,
      })],
    )).rows[0].id;

    await admin.query("select pg_sleep(0.01)");
    const first = listingEvent({ propertyId: published });
    const dependencyId = `cost-${randomUUID()}`;
    await admin.query(
      `select cribwise_monitoring.register_dependency(
        'true_cost',$1,$2,$3,$4::text[],'true-cost-v1','{}'::jsonb)`,
      [dependencyId, a, published, ["listing", "financial"]],
    );
    const firstId = await publishProactiveEvent(admin, first);
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    const initial = await alerts(alice);
    assert.equal(initial.filter((item) => item.subscription_id === propertySub).length, 1);
    assert.equal(initial.filter((item) => item.subscription_id === searchSub).length, 1);
    assert.equal(initial[0].change_status, "reported_unverified");
    assert.ok(initial.every((item) =>
      Date.parse(item.occurred_at) === Date.parse(first.occurredAt)));
    assert.equal((await admin.query(
      "select processing_status from cribwise_monitoring.events where id=$1",
      [firstId],
    )).rows[0].processing_status, "processed");
    assert.deepEqual((await admin.query(
      "select status,invalidated_by from cribwise_monitoring.dependencies where output_id=$1",
      [dependencyId],
    )).rows[0], { status: "invalidated", invalidated_by: firstId });
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), []);
    assert.equal((await alerts(alice)).length, 2);

    const stale = listingEvent({
      propertyId: published,
      availability: "confirmed_available",
      validUntil: past(2),
      amount: 16000,
    });
    await publishProactiveEvent(admin, stale);
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    const afterStale = await alerts(alice);
    assert.equal(afterStale.filter((item) => item.change_status === "outdated").length, 2);
    assert.equal(afterStale.find((item) =>
      Date.parse(item.occurred_at) === Date.parse(stale.occurredAt)).change_status, "outdated");
    await alice.query("select public.mark_cribwise_monitor_alert_read($1)", [afterStale[0].id]);
    assert.ok((await alerts(alice)).some((item) => item.id === afterStale[0].id && item.read_at));
    assert.equal((await alerts(bob)).length, 0);

    const removable = (await alice.query(
      "select public.create_cribwise_monitor_subscription('property',$1) as id",
      [published],
    )).rows[0].id;
    await publishProactiveEvent(admin, listingEvent({ propertyId: published, amount: 17000 }));
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    assert.ok((await alerts(alice)).some((item) => item.subscription_id === removable));
    await alice.query("select public.delete_cribwise_monitor_subscription($1)", [removable]);
    assert.equal((await alerts(alice)).some((item) => item.subscription_id === removable), false);
  });

  await t.test("expired evidence is surfaced as outdated and invalidates dependent outputs", async () => {
    const dependencyId = `passport-${randomUUID()}`;
    await admin.query(
      `select cribwise_monitoring.register_dependency(
        'property_passport',$1,$2,$3,$4::text[],'passport-v1','{}'::jsonb)`,
      [dependencyId, a, published, ["evidence"]],
    );
    const event = {
      version: "kw1601.1",
      idempotencyKey: randomUUID(),
      category: "evidence",
      subjectType: "evidence",
      subjectId: randomUUID(),
      ownerId: null,
      groupId: null,
      propertyId: published,
      previousVersion: "1",
      currentVersion: "2",
      changedFields: ["verification", "validity_period"],
      occurredAt: new Date().toISOString(),
      provenance: {
        sourceType: "official",
        sourceId: randomUUID(),
        sourceRevision: "evidence-v2",
        verification: "confirmed",
        observedAt: past(30),
        validUntil: past(2),
      },
      changes: {
        claimKey: "energy_rating",
        status: "outdated",
        observedAt: past(30),
        observedUntil: past(2),
      },
    };
    const eventId = await publishProactiveEvent(admin, event);
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    assert.ok((await alerts(alice)).some((item) =>
      item.category === "evidence" && item.change_status === "outdated"));
    assert.deepEqual((await admin.query(
      "select status,invalidated_by from cribwise_monitoring.dependencies where output_id=$1",
      [dependencyId],
    )).rows[0], { status: "invalidated", invalidated_by: eventId });
  });

  await t.test("community alerts require currently published property-intelligence consent", async () => {
    const entryId = randomUUID();
    const candidateId = randomUUID();
    const jobId = randomUUID();
    await admin.query("insert into kw_community.members(account) values($1) on conflict do nothing", [a]);
    await admin.query(
      `insert into kw_community.entries(id,author,anonymous,category,body,state)
       values($1,$2,true,'General','A housing observation.','published')`,
      [entryId, a],
    );
    await admin.query(
      `insert into kw_community.extraction_jobs(id,entry_id,source_revision,source_hash)
       values($1,$2,1,$3)`,
      [jobId, entryId, randomUUID().replaceAll("-", "").padEnd(64, "0")],
    );
    await admin.query("begin");
    try {
      await admin.query("alter table kw_community.extraction_candidates disable trigger user");
      await admin.query(
        `insert into kw_community.extraction_candidates(
           id,job_id,entry_id,source_revision,statement_type,status)
         values($1,$2,$3,1,'objective','accepted')`,
        [candidateId, jobId, entryId],
      );
      await admin.query("alter table kw_community.extraction_candidates enable trigger user");
      await admin.query("commit");
    } catch (error) {
      await admin.query("rollback");
      throw error;
    }
    const sub = (await alice.query(
      "select public.create_cribwise_monitor_subscription('property',$1) as id",
      [published],
    )).rows[0].id;
    await admin.query(
      `insert into kw_community.passport_enrichment(
         property_id,candidate_id,taxonomy_version,attribute_id,status,limitation,processing_version)
       values($1,$2,'test-v1','heating','published','Single-source observation.','no-consent-v1')`,
      [published, candidateId],
    );
    const unconsentedOutcomes = await runBatch(admin, proactiveEventHandlers(admin));
    assert.ok(unconsentedOutcomes.length > 0 && unconsentedOutcomes.every((item) => item === "succeeded"));
    assert.equal((await alerts(alice)).some((item) =>
      item.category === "community" && item.subscription_id === sub), false);

    await admin.query(
      `insert into kw_community.processing_permissions(
         entry_id,account,publish_permission,intelligence_permission,purpose,policy_version)
       values($1,$2,true,true,'property_intelligence','test-v1')`,
      [entryId, a],
    );
    await admin.query(
      `insert into kw_community.passport_enrichment(
         property_id,candidate_id,taxonomy_version,attribute_id,status,limitation,processing_version)
       values($1,$2,'test-v1','heating','published','Consented observation.','consent-v1')`,
      [published, candidateId],
    );
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    assert.equal((await alerts(alice)).filter((item) =>
      item.category === "community" && item.subscription_id === sub).length, 1);
    await admin.query(
      `update kw_community.processing_permissions
       set withdrawn_at=clock_timestamp(),publish_permission=false,intelligence_permission=false
       where entry_id=$1 and account=$2 and purpose='property_intelligence'`,
      [entryId, a],
    );
    await admin.query(
      `insert into kw_community.passport_enrichment(
         property_id,candidate_id,taxonomy_version,attribute_id,status,limitation,processing_version)
       values($1,$2,'test-v1','heating','published','Withdrawn observation.','withdrawn-v1')`,
      [published, candidateId],
    );
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    assert.equal((await alerts(alice)).filter((item) =>
      item.category === "community" && item.subscription_id === sub).length, 1);
  });

  await t.test("delayed events do not alert subscriptions created after the change", async () => {
    const old = listingEvent({ propertyId: published, occurredAt: past(3) });
    await publishProactiveEvent(admin, old);
    const created = (await alice.query(
      "select public.create_cribwise_monitor_subscription('property',$1) as id",
      [published],
    )).rows[0].id;
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    assert.equal((await alerts(alice)).filter((item) => item.subscription_id === created).length, 0);
  });

  await t.test("comparison subscriptions are owner-scoped and expired subscriptions stop alerting", async () => {
    const comparisonId = `comparison-${randomUUID()}`;
    await alice.query(
      `insert into public.cribwise_library(user_id,kind,item_id,payload)
       values($1,'comparison',$2,$3::jsonb)`,
      [a, comparisonId, JSON.stringify({ id: comparisonId, options: ["one", "two"] })],
    );
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    const comparisonSub = (await alice.query(
      `select public.create_cribwise_monitor_subscription(
        'comparison',null,$1) as id`,
      [comparisonId],
    )).rows[0].id;
    await admin.query("select pg_sleep(0.01)");
    await alice.query(
      `update public.cribwise_library set updated_at=clock_timestamp(),
         payload=payload || '{"notes":"updated"}'::jsonb
       where user_id=$1 and kind='comparison' and item_id=$2`,
      [a, comparisonId],
    );
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    assert.equal((await alerts(alice)).filter((item) =>
      item.subscription_id === comparisonSub && item.category === "comparison").length, 1);
    assert.equal((await alerts(bob)).some((item) => item.subscription_id === comparisonSub), false);

    const expiring = (await alice.query(
      `select public.create_cribwise_monitor_subscription(
        'property',$1,null,null,null,clock_timestamp()+interval '100 milliseconds') as id`,
      [published],
    )).rows[0].id;
    await admin.query("select pg_sleep(0.15)");
    await publishProactiveEvent(admin, listingEvent({ propertyId: published }));
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    const subscriptions = (await alice.query(
      "select public.list_cribwise_monitor_subscriptions() as items",
    )).rows[0].items;
    assert.equal(subscriptions.find((item) => item.id === expiring).status, "expired");
    assert.equal((await alerts(alice)).some((item) => item.subscription_id === expiring), false);
  });

  await t.test("failed event jobs remain available for bounded operator review", async () => {
    const eventId = await publishProactiveEvent(admin, listingEvent());
    await admin.query(
      "update cribwise_jobs.queue set max_attempts=1 where event_id=$1",
      [eventId],
    );
    const outcomes = await runBatch(admin, {
      process_intelligence_event: async () => { throw new Error("synthetic transient failure"); },
    });
    assert.deepEqual(outcomes, ["failed"]);
    const { rows } = await admin.query(
      "select * from cribwise_monitoring.failed_jobs(10) where event_id=$1",
      [eventId],
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].failure_code, "transient");
    assert.equal(rows[0].attempts, 1);
    assert.ok(!JSON.stringify(rows).includes("synthetic transient failure"));
  });
}
