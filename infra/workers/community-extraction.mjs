// Server-only adapter for private KW-901 extraction jobs.
async function query(db,sql,params) {
  let timer;
  try {
    return await Promise.race([db.query(sql,params),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error()),3000);
    })]);
  } catch { throw Error("Extraction queue operation unconfirmed"); }
  finally {clearTimeout(timer);}
}
export async function claimCommunityExtractions(db, limit = 1) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 4) throw new Error("Invalid claim");
  const { rows } = await query(db,"select * from kw_community.claim_extractions($1)", [limit]);
  return rows;
}

export async function settleCommunityExtraction(db, row, outcome, result = {}) {
  const { rows } = await query(db,
    "select kw_community.settle_extraction($1,$2,$3,$4,$5,$6) as state",
    [
      row.id,
      row.lease_token,
      outcome,
      result.model ?? null,
      result.candidates ? JSON.stringify(result.candidates) : null,
      result.error ?? null,
    ],
  );
  return rows[0].state;
}

export async function runCommunityExtractionBatch(db, handler, { limit = 1, timeoutMs = 10000 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 4 ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 20000 ||
      typeof handler !== "function") throw new Error("Invalid worker configuration");
  const deadline=performance.now()+timeoutMs;
  const rows=await claimCommunityExtractions(db,limit);
  const states=await Promise.allSettled(rows.map(async row=>{
    const controller=new AbortController();
    const remaining=Math.floor(deadline-performance.now());
    if(remaining<=0) return settleCommunityExtraction(db,row,"timeout");
    let timer;
    let result;
    let outcome="success";
    try {
      const input=Object.freeze({
        jobId:row.id,entryId:row.entry_id,sourceRevision:row.source_revision,sourceHash:row.source_hash,
        promptVersion:row.prompt_version,schemaVersion:row.schema_version,attempt:row.attempts,
      });
      const timeout=new Promise((_,reject)=>{
        timer=setTimeout(()=>{controller.abort();reject(new Error());},remaining);
      });
      result=await Promise.race([timeout,Promise.resolve().then(()=>handler(input,controller.signal))]);
      if(performance.now()>=deadline) outcome="timeout";
      else if(!Array.isArray(result?.candidates) || result.candidates.length>100 ||
        Buffer.byteLength(JSON.stringify(result.candidates))>262144) outcome="permanent";
    } catch(error) {
      outcome=controller.signal.aborted?"timeout":error?.permanent?"permanent":"transient";
    } finally {clearTimeout(timer);}
    return settleCommunityExtraction(db,row,outcome,outcome==="success"?result:{});
  }));
  return states.map(state=>state.status==="fulfilled"?state.value:"unconfirmed");
}
