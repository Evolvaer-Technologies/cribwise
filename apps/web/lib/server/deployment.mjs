// This file runs during Next configuration and server startup. Never include values in errors.
function reject(field) { throw Error("Unsafe deployment configuration ("+field+")"); }
function origin(raw) {
  let url;
  try {url=new URL(raw);} catch {reject("origin");}
  if(url.protocol!=="https:" || ![url.origin,url.origin+"/"].includes(raw)) reject("origin");
  return url.origin;
}
const credentials=["KRIBWISE_STORE_RPC_TOKEN","KRIBWISE_API_RPC_TOKEN","KRIBWISE_PARTNER_RPC_TOKEN","KRIBWISE_PAYMENT_RPC_TOKEN"];
const integrations=["KRIBWISE_STORE_SECRET","KRIBWISE_STORE_ID_KEY","OPENAI_API_KEY","KRIBWISE_AI_HASH_KEY","KRIBWISE_AI_REDIS_TOKEN","KRIBWISE_IMPORT_REDIS_TOKEN",
  "STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","RELOCATION_TRANSPORT_TOKEN","KRIBWISE_PARTNER_KEYS",...credentials];
export function validateDeployment(env) {
  const stage=env.KRIBWISE_ENV || env.VERCEL_ENV || (env.GITHUB_ACTIONS==="true"?"ci":"development");
  if(!["development","ci","preview","staging","production"].includes(stage)) reject("environment");
  if(env.VERCEL_ENV && stage!==env.VERCEL_ENV &&
    !(stage==="staging" && env.VERCEL_ENV==="production")) reject("host target");
  if(env.GITHUB_ACTIONS==="true" && stage!=="ci") reject("CI target");
  for(const key of Object.keys(env)) {
    if(key.startsWith("NEXT_PUBLIC_") && env[key] && /SECRET|PASSWORD|SERVICE_ROLE|PRIVATE_KEY|TOKEN|DATABASE_URL|API_KEY/.test(key))
      reject("public secret");
  }
  const url=env.NEXT_PUBLIC_SUPABASE_URL;
  const key=env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const local=url && /^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}\/?$/.test(url);
  // Synthetic marker values exist only in the isolated browser build.
  const canary=stage==="ci" && url==="http://127.0.0.1:1" && key==="kw103-public-control";
  for(const name of ["DATABASE_URL","SUPABASE_DB_URL","KRIBWISE_DELETION_DB_URL",
    "KRIBWISE_CONTRIBUTOR_CLEANUP_DB_URL","KRIBWISE_CONTRIBUTOR_STORAGE_URL",
    "KRIBWISE_CONTRIBUTOR_STORAGE_KEY","SUPABASE_SECRET_KEY","SUPABASE_SERVICE_ROLE_KEY"])
    if(env[name] && !(canary && /^kw103-fake-[a-z]+-canary$/.test(env[name]))) reject("privileged web key");
  if(key && !local && !(stage==="ci" && !url && key==="fixture-only") && !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) reject("publishable key");
  if(stage!=="production" && /^([sr]k)_live_/.test(env.STRIPE_SECRET_KEY??"")) reject("live payments");
  if(stage==="ci" || stage==="preview") {
    if(url && !(stage==="ci" && local)) reject("non-local fixture");
    for(const name of integrations) if(env[name] &&
      !(canary && /^kw\d+-fake-[a-z]+-canary$/.test(env[name])) &&
      !(stage==="ci" && local && name==="KRIBWISE_API_RPC_TOKEN" && env[name]==="test-only-server"))
      reject("fixture credential");
    if(env.KRIBWISE_ADMIN_ENABLED==="true") reject("fixture administration");
    return stage;
  }
  const liveRealFlags=["NEXT_PUBLIC_INTENT_REAL","NEXT_PUBLIC_PULSE_REAL_DISCOVERY",
    "NEXT_PUBLIC_PROPERTY_WATCHING_REAL","NEXT_PUBLIC_PULSE_PROPERTY_REAL",
    "NEXT_PUBLIC_PROFESSIONAL_ANALYTICS_REAL"];
  if(stage==="production" && liveRealFlags.some(name=>env[name]==="fixture"))
    reject("live production flag");
  const values=credentials.map(k=>env[k]).filter(Boolean);
  if(new Set(values).size!==values.length) reject("shared RPC token");
  const quotaKeys=["KRIBWISE_AI_REDIS_URL","KRIBWISE_IMPORT_REDIS_URL"];
  if(stage==="development" && (!url || local) && !quotaKeys.some(k=>env[k])) return stage;
  let targets;
  try {targets=JSON.parse(env.KRIBWISE_TARGETS);} catch {reject("target registry");}
  if(!targets?.production || !targets.staging || !targets[stage]) reject("target registry");
  const seen=new Set();
  for(const target of Object.values(targets)) {
    for(const value of [target.supabase,target.site]) {
      const address=origin(value);
      if(seen.has(address)) reject("shared target");
      seen.add(address);
    }
  }
  const target=targets[stage];
  if(!(stage==="development" && (!url || local)) && (origin(url)!==origin(target.supabase) || !key)) reject("database target");
  if(stage!=="development" && origin(env.KRIBWISE_SITE_ORIGIN)!==origin(target.site)) reject("site target");
  if(env.COMMERCE_BASE_URL && origin(env.COMMERCE_BASE_URL)!==origin(target.site)) reject("commerce callback");
  if(stage!=="development" && (env.KRIBWISE_AI_DIR || env.KRIBWISE_IMPORT_DIR)) reject("ephemeral quota storage");
  if(stage!=="development" && env.OPENAI_API_KEY && (!env.KRIBWISE_AI_REDIS_URL || !env.KRIBWISE_AI_REDIS_TOKEN ||
    !env.KRIBWISE_AI_HASH_KEY)) reject("AI limits");
  for(const k of quotaKeys) if(env[k]) {
    const endpoint=origin(env[k]);
    if(!target[k] || endpoint!==origin(target[k]) ||
      Object.values(targets).some(t=>t!==target && quotaKeys.some(key=>t[key] && origin(t[key])===endpoint))) reject("quota target");
  }
  return stage;
}

export function validateStagingTests(env) {
  const staging=origin(env.KW_LIVE_SUPABASE_URL);
  const registry=env.KRIBWISE_TARGETS;
  let targets;
  try { targets=JSON.parse(registry); } catch { reject("staging registry"); }
  if(staging!==origin(targets?.staging?.supabase) || staging===origin(targets?.production?.supabase) ||
     !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(env.KW_LIVE_SUPABASE_PUBLISHABLE_KEY??"")) reject("staging tests");
}
