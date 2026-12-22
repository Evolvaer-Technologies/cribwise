// The scheduler supplies a trusted APNs/FCM adapter. Never copy alert fields into a push message.
export function preview(platform) {
  const title="Kribwise",body="An update is available.",url="kribwise://homes";
  if(platform==="ios") return {aps:{alert:{title,body}},url};
  if(platform==="android") return {notification:{title,body},data:{url},
    android:{notification:{channel_id:"updates",visibility:"PRIVATE"}}};
  throw Error("Unknown push platform");
}

export async function deliverMobileAlert(db,alertId,send) {
  const {rows}=await db.query("select * from private.mobile_push_targets($1)",[alertId]);
  let sent=0;
  for(const {platform,token,delivery} of rows) {
    const signal=AbortSignal.timeout(5000);
    try {
      await Promise.race([
        send({platform,token,payload:preview(platform),idempotencyKey:alertId+"."+delivery,signal}),
        new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(Error()),{once:true})),
      ]);
      sent++;
    } catch { /* Provider failures can contain credentials. Return counts only. */ }
  }
  return {sent,failed:rows.length-sent};
}
