import {test} from "node:test";
import assert from "node:assert/strict";
import {stage} from "../../scripts/stage-release.mjs";

const env={
  GITHUB_SHA:"a".repeat(40), GITHUB_REF:"refs/heads/main",
  KW_STAGING_ORIGIN:"https://stage.example.invalid",
  KW_STAGING_PROJECT_ID:"prj_stage", KW_PRODUCTION_PROJECT_ID:"prj_prod",
  KW_STAGING_HOOK:"https://api.vercel.com/v1/integrations/deploy/prj_stage/synthetic",
  KRIBWISE_TARGETS:JSON.stringify({
    staging:{site:"https://stage.example.invalid",supabase:"https://stage-db.example.invalid"},
    production:{site:"https://example.invalid",supabase:"https://db.example.invalid"},
  }),
};
const response=()=>new Response(null,{status:204,headers:{"x-kribwise-revision":env.GITHUB_SHA}});
test("staging is read-only by default and triggers only once when requested",async()=>{
  for (const deploy of ["false","true"]){
    const calls=[];
    assert.equal(await stage({...env,DEPLOY_STAGING:deploy},async(url,options)=>{
      calls.push(options.method??"GET");
      assert.equal(options.redirect,"error");
      return response();
    }),env.KW_STAGING_ORIGIN);
    assert.deepEqual(calls,deploy==="true"?["POST","GET"]:["GET"]);
  }
});
test("wrong branch, production targets and foreign hooks fail before network access",async()=>{
  let calls=0;
  for(const extra of [{GITHUB_REF:"refs/heads/other"},{KW_STAGING_ORIGIN:"https://example.invalid"},
    {KW_PRODUCTION_PROJECT_ID:"prj_stage"},{KW_STAGING_HOOK:env.KW_STAGING_HOOK.replace("prj_stage","prj_prod")},
    {KW_STAGING_HOOK:env.KW_STAGING_HOOK+"/extra"}]){
    await assert.rejects(stage({...env,...extra,DEPLOY_STAGING:"true"},async()=>{calls++;return response();}));
  }
  assert.equal(calls,0);
});
test("stale revision cannot pass smoke gate",async()=>{
  let calls=0;
  await assert.rejects(stage(env,async()=>{calls++;return new Response(null,{status:204});},async()=>{}),/revision mismatch/);
  assert.equal(calls,40);
});

import {summarize} from "../../scripts/operation-summary.mjs";
test("summaries never replay input and separate reservations, missing estimates and failures",async()=>{
  const example={event:"kw.operation.v1",service:"ai",reservedNanoUsd:12,private:"sensitive"};
  const result=await summarize(["sensitive",JSON.stringify({...example,status:502,estimatedNanoUsd:null}),
    JSON.stringify({...example,status:200,estimatedNanoUsd:5,latencyMs:2100})]);
  assert.deepEqual(result.services.ai,{requests:2,errors:1,limited:0,slow:1,measured:1,
    reservedNanoUsd:24,estimatedNanoUsd:5,unknownEstimates:1});
  assert.equal(result.ignored,1);
  assert.ok(!JSON.stringify(result).includes("sensitive"));
});
