// Trusted log consumer. The database role needs EXECUTE on the two sample routines only.
// Pass the stable event envelope ID on redelivery. Never persist the raw payload.
export async function recordOperationalSample(db,{id,time,type,data}) {
  if (type==="provider.probe") {
    return db.query("select cribwise_admin.provider_sample($1,$2,$3,$4,$5,$6,$7,$8)",
      [id,time,data.provider,data.available,data.schemaFailed,data.remaining,data.quota,data.dataAt]);
  }
  if (type==="ai.evaluation") {
    return db.query("select cribwise_admin.model_sample($1,$2,$3,'evaluation',null,null,null,null,$4,$5)",
      [id,time,data.model,data.suite,data.score]);
  }
  if (type!=="ai.usage") throw Error("Unknown sample type");
  return db.query("select cribwise_admin.model_sample($1,$2,$3,$4,$5,$6,$7,$8,null,null)",
    [id,time,data.model,data.outcome,data.latencyMs,data.inputTokens,data.outputTokens,data.estimatedUsd]);
}
