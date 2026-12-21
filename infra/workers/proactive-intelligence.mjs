import { PermanentFailure, runBatch } from "./enrichment.mjs";

export async function publishProactiveEvent(db, event) {
  const { rows } = await db.query(
    "select cribwise_monitoring.publish_event($1::jsonb) as id",
    [JSON.stringify(event)],
  );
  return rows[0].id;
}

export async function processProactiveEvent(db, eventId) {
  if (typeof eventId !== "string") throw new PermanentFailure("Missing event reference");
  const { rows } = await db.query(
    "select cribwise_monitoring.process_event($1) as result",
    [eventId],
  );
  await db.query("select cribwise_monitoring.process_profile_event($1)", [eventId]);
  return rows[0].result;
}

export async function recordFinancialSnapshot(db, snapshot) {
  const { rows } = await db.query(
    `select cribwise_monitoring.record_financial_snapshot(
      $1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) as id`,
    [
      snapshot.profileId,
      snapshot.scenarioId,
      snapshot.propertyId,
      snapshot.currency,
      snapshot.monthlyTotalMinor,
      JSON.stringify(snapshot.costInputs),
      snapshot.calculationVersion,
      snapshot.observedAt ?? new Date().toISOString(),
      snapshot.validUntil ?? null,
    ],
  );
  return rows[0].id;
}

export async function recordDecisionSnapshot(db, snapshot) {
  const { rows } = await db.query(
    `select cribwise_monitoring.record_decision_snapshot(
      $1,$2,$3,$4,$5::jsonb) as id`,
    [
      snapshot.profileId,
      snapshot.comparisonId,
      snapshot.evidenceVersion,
      snapshot.calculationVersion,
      JSON.stringify(snapshot.results),
    ],
  );
  return rows[0].id;
}

export function proactiveEventHandlers(db) {
  return {
    process_intelligence_event: async ({ eventId }) => processProactiveEvent(db, eventId),
  };
}

export function notificationEmailHandlers(db, sendEmail) {
  if (typeof sendEmail !== "function")
    throw new TypeError("A notification email provider is required");
  return {
    deliver_notification_email: async ({ deliveryId }) => {
      if (typeof deliveryId !== "string")
        throw new PermanentFailure("Missing notification delivery reference");
      const { rows } = await db.query(
        "select cribwise_monitoring.prepare_notification_email($1) as message",
        [deliveryId],
      );
      const message = rows[0]?.message;
      if (!message) return;
      await sendEmail(message);
      await db.query(
        "select cribwise_monitoring.complete_notification_email($1)",
        [deliveryId],
      );
    },
  };
}

export async function runNotificationEmailBatch(db, sendEmail, options) {
  const handlers = notificationEmailHandlers(db, sendEmail);
  await db.query("select cribwise_monitoring.materialize_due_email_deliveries(20)");
  return runBatch(db, handlers, options);
}
