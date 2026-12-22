// Runs only after the protected staging job checks CI for this exact commit.
import {setTimeout as wait} from "node:timers/promises";
import {pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";

export function releaseTarget(env) {
  const targets=JSON.parse(env.KRIBWISE_TARGETS);
  const site=targets.staging.site;
  const prod=new URL(targets.production.site);
  const url=new URL(site);
  if (url.origin!==site || url.protocol!=="https:" || prod.protocol!=="https:" ||
      url.hostname===prod.hostname || site!==env.KW_STAGING_ORIGIN ||
      new URL(targets.staging.supabase).hostname===new URL(targets.production.supabase).hostname ||
      env.GITHUB_REF!=="refs/heads/main" || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA))
    throw Error("Invalid staging target");
  return site;
}

export async function stage(env,request=fetch,sleep=wait) {
  const site=releaseTarget(env);
  const options=()=>({redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
  if (env.DEPLOY_STAGING==="true") {
    const project=env.KW_STAGING_PROJECT_ID;
    const hook=env.KW_STAGING_HOOK;
    if (!/^prj_[a-zA-Z0-9]+$/.test(project) || !/^prj_[a-zA-Z0-9]+$/.test(env.KW_PRODUCTION_PROJECT_ID) ||
        project===env.KW_PRODUCTION_PROJECT_ID || !hook?.startsWith("https://api.vercel.com/v1/integrations/deploy/"+project+"/") ||
        !/^[a-zA-Z0-9_-]+$/.test(hook.split("/").at(-1)) || hook.split("/").length!==8)
      throw Error("Rejected staging hook");
    const deployment=await request(hook,{...options(),method:"POST"});
    await deployment.body?.cancel();
    if (!deployment.ok) throw Error("Staging trigger failed");
  }
  for(let i=0;i<40;i++) {
    const response=await request(site+"/api/staging/revision",options()).catch(()=>null);
    await response?.body?.cancel();
    if(response?.status===204 && response.headers.get("x-kribwise-revision")===env.GITHUB_SHA) return site;
    await sleep(10000);
  }
  throw Error("Staging revision mismatch");
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const site=await stage(process.env);
    const smoke=spawnSync(process.execPath,["scripts/smoke.mjs"],{stdio:"inherit",env:{KW_SMOKE_ORIGIN:site}});
    if (smoke.status!==0) throw Error();
    const revision=await fetch(site+"/api/staging/revision",{redirect:"error",signal:AbortSignal.timeout(8000)});
    if (revision.status!==204 || revision.headers.get("x-kribwise-revision")!==process.env.GITHUB_SHA) throw Error();
    console.log("Verified staging",process.env.GITHUB_SHA);
  } catch {
    console.error("Staging gate failed. Check CI, project pins, hook and deployed revision.");
    process.exitCode=1;
  }
}
