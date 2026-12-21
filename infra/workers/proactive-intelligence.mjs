import { PermanentFailure } from "./enrichment.mjs";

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
  return rows[0].result;
}

export function proactiveEventHandlers(db) {
  return {
    process_intelligence_event: async ({ eventId }) => processProactiveEvent(db, eventId),
  };
}
