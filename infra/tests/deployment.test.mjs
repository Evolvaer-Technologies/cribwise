import {test} from "node:test";
import assert from "node:assert/strict";
import {validateDeployment,validateStagingTests} from "../../apps/web/lib/server/deployment.mjs";

const targets={
  production:{site:"https://www.example.invalid",supabase:"https://prod.example.invalid"},
  staging:{site:"https://stage.example.invalid",supabase:"https://test.example.invalid"},
};
const production={
  KRIBWISE_ENV:"production",KRIBWISE_TARGETS:JSON.stringify(targets),
  KRIBWISE_SITE_ORIGIN:targets.production.site,NEXT_PUBLIC_SUPABASE_URL:targets.production.supabase,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",
};
test("isolated development, CI and preview cannot select a live project",()=>{
  for(const stage of ["development","ci","preview"]){
    assert.equal(validateDeployment({KRIBWISE_ENV:stage}),stage);
    assert.throws(()=>validateDeployment({...production,KRIBWISE_ENV:stage}));
  }
  assert.equal(validateDeployment({NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321"}),"development");
  assert.throws(()=>validateDeployment({...production,GITHUB_ACTIONS:"true"}));
  assert.throws(()=>validateDeployment({...production,VERCEL_ENV:"preview"}));
  assert.throws(()=>validateDeployment({VERCEL_ENV:"preview",OPENAI_API_KEY:"private"}));
  assert.throws(()=>validateDeployment({KRIBWISE_ENV:"typo"}));
});
test("staging and production pins cannot overlap, including remote tests",()=>{
  assert.equal(validateDeployment(production),"production");
  const staging={...production,KRIBWISE_ENV:"staging",KRIBWISE_SITE_ORIGIN:targets.staging.site,
    NEXT_PUBLIC_SUPABASE_URL:targets.staging.supabase};
  assert.equal(validateDeployment(staging),"staging");
  assert.throws(()=>validateDeployment({...staging,NEXT_PUBLIC_SUPABASE_URL:targets.production.supabase}));
  assert.throws(()=>validateDeployment({...staging,KRIBWISE_TARGETS:JSON.stringify({...targets,staging:targets.production})}));
  const live={KW_LIVE_SUPABASE_URL:targets.staging.supabase,KRIBWISE_TARGETS:production.KRIBWISE_TARGETS,
    KW_LIVE_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_test"};
  validateStagingTests(live);
  assert.throws(()=>validateStagingTests({...live,KW_LIVE_SUPABASE_URL:targets.production.supabase}));
});
test("live real-adapter flags are rejected in production",()=>{
  for(const name of ["NEXT_PUBLIC_INTENT_REAL","NEXT_PUBLIC_PULSE_REAL_DISCOVERY",
    "NEXT_PUBLIC_PROPERTY_WATCHING_REAL","NEXT_PUBLIC_PULSE_PROPERTY_REAL",
    "NEXT_PUBLIC_PROFESSIONAL_ANALYTICS_REAL"]) {
    assert.throws(()=>validateDeployment({...production,[name]: "fixture"}),/live production flag/);
  }
  assert.equal(validateDeployment({...production,KRIBWISE_ENV:"staging",
    KRIBWISE_SITE_ORIGIN:"https://stage.example.invalid",
    NEXT_PUBLIC_SUPABASE_URL:"https://test.example.invalid",
    NEXT_PUBLIC_INTENT_REAL:"fixture"}),"staging");
});
test("reject broad keys, cross-service reuse, browser secrets and unbudgeted AI without echoing input",()=>{
  for(const extra of [{SUPABASE_SERVICE_ROLE_KEY:"credential"},{NEXT_PUBLIC_API_KEY:"credential"},
    {NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"sb_secret_credential"},{DATABASE_URL:"credential"},
    {KRIBWISE_CONTRIBUTOR_CLEANUP_DB_URL:"credential"},
    {KRIBWISE_CONTRIBUTOR_STORAGE_URL:"https://storage.example.invalid"},
    {KRIBWISE_CONTRIBUTOR_STORAGE_KEY:"credential"},
    {KRIBWISE_API_RPC_TOKEN:"credential",KRIBWISE_PAYMENT_RPC_TOKEN:"credential"},
    {OPENAI_API_KEY:"credential"},{KRIBWISE_IMPORT_REDIS_URL:"https://credential.invalid"}]){
    assert.throws(()=>validateDeployment({...production,...extra}),error=>!error.message.includes("credential"));
  }
});
test("Redis cannot be reused across environments even for different services",()=>{
  const redis="https://quota.example.invalid";
  const registry={
    staging:{...targets.staging,KRIBWISE_IMPORT_REDIS_URL:redis},
    production:{...targets.production,KRIBWISE_AI_REDIS_URL:redis},
  };
  assert.throws(()=>validateDeployment({...production,KRIBWISE_TARGETS:JSON.stringify(registry),
    KRIBWISE_AI_REDIS_URL:redis}),/quota target/);
});

test("public Pulse defaults enable only the five example features and respect overrides", async () => {
  const {pulsePreviewDefaults} = await import("../../apps/web/next.config.mjs");
  const flags = pulsePreviewDefaults(validateDeployment(production), production);
  assert.deepEqual(flags, {
    NEXT_PUBLIC_PULSE_DISCOVERY:"fixture",
    NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW:"fixture",
    NEXT_PUBLIC_PROPERTY_WATCHING_PREVIEW:"fixture",
    NEXT_PUBLIC_PROFESSIONAL_ANALYTICS:"fixture",
    NEXT_PUBLIC_PULSE_STUDIO:"fixture",
  });
  for (const stage of ["development","ci","preview","staging"]) {
    assert.deepEqual(pulsePreviewDefaults(stage, {}), {});
  }
  assert.deepEqual(pulsePreviewDefaults("production",{KRIBWISE_PULSE_PREVIEW:"off"}), {});
  const disabled = pulsePreviewDefaults("production",{
    NEXT_PUBLIC_PULSE_DISCOVERY:"off", NEXT_PUBLIC_PULSE_REAL_PUBLISH:"fixture",
  });
  assert.equal(disabled.NEXT_PUBLIC_PULSE_DISCOVERY, undefined);
  assert.equal(disabled.NEXT_PUBLIC_PULSE_STUDIO, undefined);
});
