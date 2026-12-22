// Read a bounded export of raw JSON events. Never echo untrusted input.
import {createInterface} from "node:readline";
import {pathToFileURL} from "node:url";

export async function summarize(lines) {
  const services=new Map();
  let ignored=0;
  for await (const line of lines) {
    let e;
    try { e=JSON.parse(line); } catch { ignored++; continue; }
    if(e?.event!=="kw.operation.v1" || !["framework","catalogue","sandbox","api","ai"].includes(e.service)
      || !Number.isInteger(e.status) || e.status<100 || e.status>599) { ignored++; continue; }
    const row=services.get(e.service)??{requests:0,errors:0,limited:0,slow:0,measured:0,
      estimatedNanoUsd:0,reservedNanoUsd:0,unknownEstimates:0};
    services.set(e.service,row);
    row.requests++;
    if(e.status>=500) row.errors++;
    if(e.status===429) row.limited++;
    if(Number.isInteger(e.latencyMs) && e.latencyMs>=0){
      row.measured++;
      if(e.latencyMs>=2000) row.slow++;
    }
    if(e.service==="ai"){
      for(const field of ["estimatedNanoUsd","reservedNanoUsd"]){
        if(Number.isSafeInteger(e[field]) && e[field]>=0 && Number.isSafeInteger(row[field]+e[field]))
          row[field]+=e[field];
        else if(field==="estimatedNanoUsd") row.unknownEstimates++;
      }
    }
  }
  return {ignored,services:Object.fromEntries(services)};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const summary=await summarize(createInterface({input:process.stdin}));
  console.log(JSON.stringify(summary));
  if(!Object.keys(summary.services).length) process.exitCode=2;
}
