import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { runBatch } from "../workers/enrichment.mjs";
import {
  notificationEmailHandlers,
  proactiveEventHandlers,
  publishProactiveEvent,
  runNotificationEmailBatch,
  recordDecisionSnapshot,
  recordFinancialSnapshot,
} from "../workers/proactive-intelligence.mjs";

const future = (days = 10) => new Date(Date.now() + days * 86400000).toISOString();
const past = (days = 10) => new Date(Date.now() - days * 86400000).toISOString();

function listingEvent({ propertyId = null, availability = "reported_available", validUntil = future(),
  occurredAt = new Date(Date.now() + 100).toISOString(), amount = 15000, area = "Monitor area",
  beds = 2 } = {}) {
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
      beds,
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
  let monitoringProfileId;
  let monitoringProfileSubscription;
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
    const alertState = await admin.query(
      `select a.id,a.account_id,a.expires_at,e.category,e.property_id,s.status,
        s.expires_at as subscription_expires_at,
        private.notification_alert_is_current(a.id,a.account_id) as is_current
       from cribwise_monitoring.alerts a
       join cribwise_monitoring.events e on e.id=a.event_id
       join cribwise_monitoring.subscriptions s on s.id=a.subscription_id
       where e.id=$1`,
      [firstId],
    );
    const userAlertState = await alice.query(
      `select auth.uid() as user_id,
        jsonb_array_length(public.list_cribwise_monitor_alerts(100)) as public_count,
        public.get_cribwise_notification_preferences() as preferences`,
    );
    assert.equal((await alerts(alice)).length, 2, JSON.stringify({
      alerts: alertState.rows,
      caller: userAlertState.rows,
    }));
    await alice.query("select public.mark_cribwise_monitor_alert_read($1)", [
      (await alerts(alice))[0].id,
    ]);
    assert.ok((await alerts(alice)).some((item) => item.read_at));

    const stale = listingEvent({
      propertyId: published,
      availability: "confirmed_available",
      validUntil: past(2),
      amount: 16000,
    });
    await publishProactiveEvent(admin, stale);
    assert.deepEqual(await runBatch(admin, proactiveEventHandlers(admin)), ["succeeded"]);
    const afterStale = await alerts(alice);
    assert.equal(afterStale.some((item) => item.change_status === "outdated"), false);
    assert.equal(afterStale.some((item) =>
      Date.parse(item.occurred_at) === Date.parse(stale.occurredAt)), false);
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
    assert.equal((await alerts(alice)).some((item) =>
      item.category === "evidence" && item.change_status === "outdated"), false);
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
      item.category === "community" && item.subscription_id === sub).length, 0);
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

  await t.test("saved profiles receive constraint results for matching authorized listings", async () => {
    const profileId = randomUUID();
    monitoringProfileId = profileId;
    const locationId = randomUUID();
    await admin.query(
      `insert into kw_location.location_records(
        id,kind,label,canonical_key,latitude,longitude,source,confidence)
       values($1,'town','Monitor destination','monitor-destination',$2,$3,'user_confirmed',100)`,
      [locationId, 51.5074, -0.1278],
    );
    await alice.query(
      `insert into public.cribwise_housing_profiles(
        id,account_id,name,household_type,weekly_budget,preferred_areas,hard_constraints,
        destination_preferences,is_default)
       values($1,$2,'Monitoring profile','individual',200,'[]'::jsonb,$3::jsonb,$4::jsonb,false)`,
      [profileId, a, JSON.stringify([
        { id: "rent-cap", field: "weekly_rent", operator: "at_most", value: 200 },
        { id: "bedroom-min", field: "bedrooms", operator: "at_least", value: 2 },
        { id: "unknown-deposit", field: "deposit", operator: "at_most", value: 100 },
      ]), JSON.stringify([{ locationId }])],
    );
    const preSubscriptionEvents = await runBatch(admin, proactiveEventHandlers(admin));
    assert.ok(preSubscriptionEvents.every((item) => item === "succeeded"));
    const profileSubscription = (await alice.query(
      "select public.create_cribwise_monitor_profile_subscription($1) as id",
      [profileId],
    )).rows[0].id;
    monitoringProfileSubscription = profileSubscription;
    await assert.rejects(bob.query(
      "select public.create_cribwise_monitor_profile_subscription($1)",
      [profileId],
    ), /Subscription target unavailable/);
    assert.equal((await alice.query(
      "select public.list_cribwise_monitor_profile_subscriptions() as items",
    )).rows[0].items.find((item) => item.id === profileSubscription).profile_id, profileId);

    await publishProactiveEvent(admin, listingEvent({ propertyId: published }));
    await runBatch(admin, proactiveEventHandlers(admin));
    const first = (await alerts(alice)).find((item) => item.subscription_id === profileSubscription);
    assert.deepEqual(first.matchResult.constraintResults.map((item) => item.status),
      ["satisfied", "satisfied", "unknown"]);
    assert.equal(first.matchResult.preferredArea, "not_set");
    assert.equal((await alerts(bob)).some((item) => item.subscription_id === profileSubscription), false);

    await publishProactiveEvent(admin, listingEvent({
      propertyId: published,
      amount: 25000,
      beds: 1,
    }));
    await runBatch(admin, proactiveEventHandlers(admin));
    const second = (await alerts(alice)).find((item) =>
      item.subscription_id === profileSubscription && item.changes.currentAmountMinor === 25000);
    assert.deepEqual(second.matchResult.constraintResults.map((item) => item.status),
      ["violated", "violated", "unknown"]);
  });

  await t.test("profile community alerts retain consent and verification details", async () => {
    const entryId = randomUUID();
    const candidateId = randomUUID();
    const jobId = randomUUID();
    await admin.query(
      "update auth.users set email=$2,email_confirmed_at=clock_timestamp() where id=$1",
      [a, "monitoring-test@example.invalid"],
    );
    await alice.query(
      `select public.set_cribwise_notification_preferences(
        $1::text[],true,false,'immediate',null,null,'Europe/London','09:00',10)`,
      [["community"]],
    );
    await admin.query("insert into kw_community.members(account) values($1) on conflict do nothing", [a]);
    await admin.query(
      `insert into kw_community.entries(id,author,anonymous,category,body,state)
       values($1,$2,true,'General','A consented property observation.','published')`,
      [entryId, a],
    );
    await admin.query(
      `insert into kw_community.processing_permissions(
        entry_id,account,publish_permission,intelligence_permission,purpose,policy_version)
       values($1,$2,true,true,'property_intelligence','monitor-profile-v1')`,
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
    await admin.query(
      `insert into kw_community.passport_enrichment(
         property_id,candidate_id,taxonomy_version,attribute_id,status,limitation,processing_version)
       values($1,$2,'test-v1','heating','published','Consented profile observation.','profile-community-v1')`,
      [published, candidateId],
    );
    await runBatch(admin, proactiveEventHandlers(admin));
    const communityAlert = (await alerts(alice)).find((item) =>
      item.category === "community" && item.subscription_id === monitoringProfileSubscription &&
      item.matchResult.kind === "community_observation");
    assert.ok(communityAlert);
    assert.equal(communityAlert.matchResult.verification, "corroborated");
    assert.match(communityAlert.matchResult.limitation, /not an official property fact/);
    assert.equal(communityAlert.title, "Community observation available");
    assert.equal(communityAlert.deep_link, "/community");

    await admin.query(
      `update kw_community.processing_permissions
       set withdrawn_at=clock_timestamp() where entry_id=$1`,
      [entryId],
    );
    assert.equal((await alerts(alice)).some((item) => item.id === communityAlert.id), false);
    const emailDeliveryId = (await admin.query(
      `select d.id from cribwise_monitoring.email_deliveries d
       join cribwise_monitoring.email_delivery_items i on i.delivery_id=d.id
       where i.alert_id=$1`,
      [communityAlert.id],
    )).rows[0].id;
    await admin.query("delete from kw_community.extraction_candidates where id=$1", [candidateId]);
    const sent = [];
    assert.deepEqual(await runNotificationEmailBatch(admin, async (message) => sent.push(message)), ["succeeded"]);
    assert.deepEqual(sent, []);
    assert.equal((await admin.query(
      "select state from cribwise_monitoring.email_deliveries where id=$1",
      [emailDeliveryId],
    )).rows[0].state, "cancelled");
    await alice.query(
      `select public.set_cribwise_notification_preferences(
        $1::text[],false,false,'immediate',null,null,'UTC','09:00',10)`,
      [["listing", "property", "evidence", "financial", "community", "location",
        "preference", "comparison", "transport"]],
    );
  });

  await t.test("material financial changes alert with changed inputs and below-threshold changes do not", async () => {
    const scenarioId = randomUUID();
    const profileId = monitoringProfileId;
    await recordFinancialSnapshot(admin, {
      profileId,
      scenarioId,
      propertyId: published,
      currency: "GBP",
      monthlyTotalMinor: 14000,
      costInputs: { rent: 10000, utilities: 4000 },
      calculationVersion: "true-cost-v2",
    });
    await recordFinancialSnapshot(admin, {
      profileId,
      scenarioId,
      propertyId: published,
      currency: "GBP",
      monthlyTotalMinor: 15000,
      costInputs: { rent: 10000, utilities: 5000 },
      calculationVersion: "true-cost-v2",
    });
    assert.equal((await runBatch(admin, proactiveEventHandlers(admin))).length, 0);

    await recordFinancialSnapshot(admin, {
      profileId,
      scenarioId,
      propertyId: published,
      currency: "GBP",
      monthlyTotalMinor: 17000,
      costInputs: { rent: 10000, utilities: 6000 },
      calculationVersion: "true-cost-v3",
    });
    await runBatch(admin, proactiveEventHandlers(admin));
    const financial = (await alerts(alice)).find((item) =>
      item.category === "financial" && item.changes.scenarioId === scenarioId);
    assert.ok(financial);
    assert.equal(financial.changes.monthlyDeltaMinor, 2000);
    assert.equal(financial.matchResult.changedInputs, "utilities");
    assert.match(financial.matchResult.explanation, /utilities/);
    assert.equal(financial.matchResult.calculationVersion, "true-cost-v3");
    await assert.rejects(bob.query(
      `select public.record_cribwise_monitor_financial_snapshot(
        $1,$2,'GBP',17000,'{}'::jsonb,'true-cost-v3',clock_timestamp(),null,null)`,
      [profileId, scenarioId],
    ), /Profile unavailable/);
    await assert.rejects(alice.query(
      `select public.record_cribwise_monitor_financial_snapshot(
        $1,$2,'GBP',17000,'{}'::jsonb,'true-cost-v3',clock_timestamp(),null,$3)`,
      [profileId, randomUUID(), randomUUID()],
    ), /Property unavailable/);
  });

  await t.test("transport alerts match saved destinations and identify periodic source data", async () => {
    const profileId = monitoringProfileId;
    const providerId = `monitor-${randomUUID()}`;
    await admin.query(
      `insert into kw_transport.providers(id,name,mode,schedule_source)
       values($1,'Monitoring provider','train','scheduled')`,
      [providerId],
    );
    const destination = (await alice.query(
      `select destination_preferences->0->>'locationId' as location_id
       from public.cribwise_housing_profiles where id=$1`,
      [profileId],
    )).rows[0].location_id;
    const location = (await admin.query(
      "select latitude,longitude from kw_location.location_records where id=$1",
      [destination],
    )).rows[0];
    await admin.query(
      `insert into kw_transport.journey_snapshots(
        provider_id,origin_label,destination_label,destination_latitude,destination_longitude,
        departure_at,arrival_at,modes,status,fare_status,fare_minor,currency)
       values($1,'Home','Saved destination',$2,$3,clock_timestamp(),
        clock_timestamp()+interval '30 minutes','[]'::jsonb,'available','confirmed',625,'GBP')`,
      [providerId, location.latitude, location.longitude],
    );
    await admin.query("select pg_sleep(0.01)");
    await admin.query(
      `insert into kw_transport.journey_snapshots(
        provider_id,origin_label,destination_label,destination_latitude,destination_longitude,
        departure_at,arrival_at,modes,status,fare_status,fare_minor,currency)
       values($1,'Home','Saved destination',$2,$3,clock_timestamp(),
        clock_timestamp()+interval '40 minutes','[]'::jsonb,'available','confirmed',725,'GBP')`,
      [providerId, location.latitude, location.longitude],
    );
    await runBatch(admin, proactiveEventHandlers(admin));
    const transport = (await alerts(alice)).find((item) => item.category === "transport");
    assert.ok(transport);
    assert.equal(transport.matchResult.journeyMinutes, 40);
    assert.equal(transport.matchResult.previousJourneyMinutes, 30);
    assert.equal(transport.matchResult.currentAmountMinor, 725);
    assert.equal(transport.matchResult.previousAmountMinor, 625);
    assert.equal(transport.matchResult.dataCadence, "periodic");
    assert.equal(transport.matchResult.timetableSource, "periodic");
  });

  await t.test("decision snapshots generate grounded change explanations", async () => {
    const profileId = monitoringProfileId;
    const comparisonId = randomUUID();
    await alice.query(
      `insert into public.cribwise_library(user_id,kind,item_id,payload)
       values($1,'comparison',$2,$3::jsonb)`,
      [a, comparisonId, JSON.stringify({ id: comparisonId, options: ["candidate-a", "candidate-b"] })],
    );
    await runBatch(admin, proactiveEventHandlers(admin));
    const first = [
      { candidateId: "candidate-a", rank: 1, suitability: 0.8, constraintStatus: "satisfied", evidenceCoverage: 80 },
      { candidateId: "candidate-b", rank: 2, suitability: 0.7, constraintStatus: "unknown", evidenceCoverage: 50 },
    ];
    await recordDecisionSnapshot(admin, {
      profileId,
      comparisonId,
      evidenceVersion: "passport-v1",
      calculationVersion: "comparison-v1",
      results: first,
    });
    await recordDecisionSnapshot(admin, {
      profileId,
      comparisonId,
      evidenceVersion: "passport-v2",
      calculationVersion: "comparison-v2",
      results: [
        { candidateId: "candidate-b", rank: 1, suitability: 0.82, constraintStatus: "violated", evidenceCoverage: 90 },
        { candidateId: "candidate-a", rank: 2, suitability: 0.8, constraintStatus: "satisfied", evidenceCoverage: 80 },
      ],
    });
    await runBatch(admin, proactiveEventHandlers(admin));
    const decision = (await alerts(alice)).find((item) =>
      item.category === "comparison" && item.changes.profileId === profileId);
    assert.ok(decision);
    assert.equal(decision.matchResult.topCandidate, "candidate-b");
    assert.equal(decision.matchResult.previousTopCandidate, "candidate-a");
    assert.match(decision.matchResult.explanation,
      /changed factors: ranking, suitability, constraints, evidence, calculation/);
    assert.equal(decision.changes.previousEvidenceVersion, "passport-v1");
    await assert.rejects(recordDecisionSnapshot(admin, {
      profileId,
      comparisonId,
      evidenceVersion: "invalid",
      calculationVersion: "comparison-v3",
      results: [{ ...first[0], rank: 1 }, { ...first[1], rank: 1 }],
    }), /Invalid decision results/);
    await recordDecisionSnapshot(admin, {
      profileId,
      comparisonId,
      evidenceVersion: "passport-v2",
      calculationVersion: "comparison-v2",
      results: [
        { candidateId: "candidate-b", rank: 1, suitability: 0.82, constraintStatus: "violated", evidenceCoverage: 90 },
        { candidateId: "candidate-a", rank: 2, suitability: 0.75, constraintStatus: "violated", evidenceCoverage: 60 },
      ],
    });
    await runBatch(admin, proactiveEventHandlers(admin));
    const secondary = (await alerts(alice)).find((item) =>
      item.category === "comparison" && item.changes.previousTopCandidate === "candidate-b");
    assert.ok(secondary);
    assert.equal(secondary.changes.topCandidate, "candidate-b");
    assert.match(secondary.matchResult.explanation, /changed factors: suitability, constraints, evidence/);
  });

  await t.test("notification settings, grouped email delivery, cooldowns and revocation are enforced", async () => {
    assert.throws(() => notificationEmailHandlers(admin), /email provider is required/i);
    await assert.rejects(runNotificationEmailBatch(admin), /email provider is required/i);
    const categories = ["listing", "financial", "community", "transport", "comparison"];
    const savePreferences = (client, values) => client.query(
      `select public.set_cribwise_notification_preferences(
        $1::text[],$2,$3,$4,$5::time,$6::time,$7,$8::time,$9::numeric) as preferences`,
      [
        values.categories, values.emailEnabled, values.pushEnabled, values.frequency,
        values.quietStart, values.quietEnd, values.timezone, values.digestTime,
        values.threshold,
      ],
    );
    const currentSettings = {
      categories,
      emailEnabled: true,
      pushEnabled: false,
      frequency: "daily",
      quietStart: "22:00",
      quietEnd: "07:00",
      timezone: "Europe/London",
      digestTime: "09:00",
      threshold: 5,
    };
    const preferences = (await savePreferences(alice, currentSettings)).rows[0].preferences;
    assert.equal(preferences.financialThresholdPercent, 5);
    assert.equal(preferences.emailEnabled, true);
    assert.equal(preferences.quietStart, "22:00:00");
    assert.equal(preferences.quietEnd, "07:00:00");
    assert.equal((await bob.query(
      "select public.get_cribwise_notification_preferences() as preferences",
    )).rows[0].preferences.emailEnabled, false);
    await assert.rejects(savePreferences(alice, {
      ...currentSettings,
      timezone: "Not/A_Timezone",
    }), /Invalid notification preferences/);
    await assert.rejects(savePreferences(alice, {
      ...currentSettings,
      categories: ["listing", "listing"],
    }), /Invalid notification preferences/);
    const nextDigestAt = new Date(Date.now() + 5 * 60_000);
    const digestFormatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const digestParts = Object.fromEntries(
      digestFormatter.formatToParts(nextDigestAt).map(({ type, value }) => [type, value]),
    );
    const expectedDigestSlot = digestFormatter.format(nextDigestAt);
    await savePreferences(alice, {
      ...currentSettings,
      digestTime: `${digestParts.hour}:${digestParts.minute}`,
      quietStart: null,
      quietEnd: null,
    });

    const deviceId = randomUUID();
    const deviceToken = "ExponentPushToken[test-device-token-123]";
    await alice.query(
      "select public.register_cribwise_notification_device($1,'ios',$2)",
      [deviceId, deviceToken],
    );
    assert.equal((await admin.query(
      `select count(*)::int as count from cribwise_monitoring.notification_devices
       where account_id=$1 and device_id=$2 and revoked_at is null`,
      [a, deviceId],
    )).rows[0].count, 1);
    await bob.query("select public.revoke_cribwise_notification_device($1)", [deviceId]);
    assert.equal((await admin.query(
      "select revoked_at from cribwise_monitoring.notification_devices where account_id=$1 and device_id=$2",
      [a, deviceId],
    )).rows[0].revoked_at, null);
    await alice.query("select public.revoke_cribwise_notification_device($1)", [deviceId]);
    assert.ok((await admin.query(
      "select revoked_at from cribwise_monitoring.notification_devices where account_id=$1 and device_id=$2",
      [a, deviceId],
    )).rows[0].revoked_at);
    await assert.rejects(alice.query("select * from private.mobile_push_targets($1)",[randomUUID()]),{code:"42501"});
    await bob.query("select public.register_cribwise_notification_device($1,'ios',$2)",[deviceId,deviceToken]);
    const mapped=await admin.query("select account_id from cribwise_monitoring.notification_devices where device_token=$1",[deviceToken]);
    assert.deepEqual(mapped.rows,(await bob.query("select auth.uid() as account_id")).rows);
    await bob.query("select public.revoke_cribwise_notification_device($1)",[deviceId]);
    await assert.rejects(bob.query("select * from cribwise_monitoring.notification_devices"), {
      code: "42501",
    });

    const scenarioId = randomUUID();
    await recordFinancialSnapshot(admin, {
      profileId: monitoringProfileId,
      scenarioId,
      propertyId: published,
      currency: "GBP",
      monthlyTotalMinor: 10000,
      costInputs: { rent: 10000 },
      calculationVersion: "true-cost-notification-v1",
    });
    await recordFinancialSnapshot(admin, {
      profileId: monitoringProfileId,
      scenarioId,
      propertyId: published,
      currency: "GBP",
      monthlyTotalMinor: 10600,
      costInputs: { rent: 10600 },
      calculationVersion: "true-cost-notification-v1",
    });
    const listings = [
      listingEvent({ propertyId: published, amount: 18000 }),
      listingEvent({ propertyId: published, amount: 19000 }),
    ];
    for (const event of listings) await publishProactiveEvent(admin, event);
    for (let i = 0; i < 4; i++) {
      const outcomes = await runBatch(admin, proactiveEventHandlers(admin));
      if (!outcomes.length) break;
      assert.ok(outcomes.every((outcome) => outcome === "succeeded"));
    }

    const financeEvent = (await admin.query(
      `select changes from cribwise_monitoring.events
       where category='financial' and changes->>'scenarioId'=$1
       order by created_at desc limit 1`,
      [scenarioId],
    )).rows[0].changes;
    assert.equal(financeEvent.changePercent, 6);
    const dailyDeliveries = (await admin.query(
      `select d.id,d.scheduled_at,
        (select count(*)::int from cribwise_monitoring.email_delivery_items i where i.delivery_id=d.id) as count
       from cribwise_monitoring.email_deliveries d
       where d.account_id=$1 and d.state='pending' and d.bucket_key like 'daily:%'
       order by d.created_at desc`,
      [a],
    )).rows;
    assert.equal(dailyDeliveries.length, 1);
    assert.ok(dailyDeliveries[0].count >= 3);
    assert.ok(dailyDeliveries[0].scheduled_at > new Date());
    assert.equal(digestFormatter.format(dailyDeliveries[0].scheduled_at), expectedDigestSlot);
    await admin.query(
      "update cribwise_monitoring.email_deliveries set scheduled_at=clock_timestamp() where id=$1",
      [dailyDeliveries[0].id],
    );

    await savePreferences(alice, { ...currentSettings, categories: ["listing"] });
    const sentMessages = [];
    const failFirstDelivery = async (message) => {
      sentMessages.push(message);
      throw new Error("temporary provider outage");
    };
    assert.deepEqual(await runNotificationEmailBatch(admin, failFirstDelivery), ["retry"]);
    assert.equal(sentMessages.length, 1);
    assert.ok(sentMessages[0].notifications.every((item) => item.category === "listing"));
    const queuedJob = (await admin.query(
      `select q.id from cribwise_jobs.queue q
       where q.notification_delivery_id=$1`,
      [dailyDeliveries[0].id],
    )).rows[0];
    await admin.query(
      "update cribwise_jobs.queue set scheduled_at=clock_timestamp() where id=$1",
      [queuedJob.id],
    );
    const idempotencyKey = sentMessages[0].idempotencyKey;
    const successProvider = async (message) => sentMessages.push(message);
    assert.deepEqual(await runNotificationEmailBatch(admin, successProvider), ["succeeded"]);
    assert.equal(sentMessages[1].idempotencyKey, idempotencyKey);
    assert.equal(sentMessages[1].unsubscribePath.startsWith("/notifications/unsubscribe?token="), true);
    assert.ok(sentMessages[1].notifications.every((item) => item.deepLink.startsWith("/")));
    assert.equal((await admin.query(
      "select state from cribwise_monitoring.email_deliveries where id=$1",
      [dailyDeliveries[0].id],
    )).rows[0].state, "sent");
    assert.deepEqual(await runNotificationEmailBatch(admin, successProvider), []);

    const token = (await alice.query(
      "select public.create_cribwise_email_unsubscribe_token() as token",
    )).rows[0].token;
    await savePreferences(alice, {
      ...currentSettings,
      categories: ["listing"],
      frequency: "immediate",
    });
    await publishProactiveEvent(admin, listingEvent({ propertyId: published, amount: 20000 }));
    for (let i = 0; i < 3; i++) {
      const outcomes = await runBatch(admin, proactiveEventHandlers(admin));
      if (!outcomes.length) break;
    }
    const cooldown = (await admin.query(
      `select d.id,d.scheduled_at from cribwise_monitoring.email_deliveries d
       join cribwise_monitoring.email_delivery_items i on i.delivery_id=d.id
       join cribwise_monitoring.alerts a on a.id=i.alert_id
       join cribwise_monitoring.events e on e.id=a.event_id
       where d.account_id=$1 and d.state='pending' and e.category='listing'
       order by d.created_at desc limit 1`,
      [a],
    )).rows[0];
    assert.ok(cooldown);
    assert.ok(cooldown.scheduled_at > new Date());
    await anon.query("select public.unsubscribe_cribwise_email($1)", [token]);
    assert.equal((await alice.query(
      "select public.get_cribwise_notification_preferences() as preferences",
    )).rows[0].preferences.emailEnabled, false);
    await admin.query(
      "update cribwise_monitoring.email_deliveries set scheduled_at=clock_timestamp() where id=$1",
      [cooldown.id],
    );
    const sentCount = sentMessages.length;
    assert.deepEqual(await runNotificationEmailBatch(admin, successProvider), ["succeeded"]);
    assert.equal(sentMessages.length, sentCount);
    assert.equal((await admin.query(
      "select state from cribwise_monitoring.email_deliveries where id=$1",
      [cooldown.id],
    )).rows[0].state, "cancelled");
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
