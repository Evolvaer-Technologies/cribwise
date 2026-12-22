import { test } from "node:test";
import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { database,sql } from "./database.mjs";

test("synthetic extraction backlog plans",async t=>{
  assert.ok(!process.env.KW_SUPABASE_CI);
  const {admin}=await database(t);
  for(const file of readdirSync(new URL("../migrations/",import.meta.url)).filter(x=>x.endsWith(".sql")).sort())
    await admin.query(sql("../migrations/"+file));
  await admin.query(`do $$
    declare who uuid:=gen_random_uuid(); target uuid;
    begin
      insert into auth.users(id) values(who);
      insert into kw_community.members(account) values(who);
      insert into kw_community.entries(author,anonymous,category,body,state)
        values(who,true,'General','synthetic','published') returning id into target;
      insert into kw_community.extraction_jobs(entry_id,source_revision,source_hash,status)
        select target,n,lpad(n::text,64,'0'),case when n<=100 then 'queued' else 'succeeded' end
        from generate_series(1,50000) n;
    end $$;
    analyze kw_community.extraction_jobs`);
  for(const [name,query] of Object.entries({
    due:"select id from kw_community.extraction_jobs where status in ('queued','retry') and scheduled_at<=statement_timestamp() order by scheduled_at,id limit 4 for update skip locked",
    expired:"select id from kw_community.extraction_jobs where status='running' and lease_until<=statement_timestamp() order by lease_until,id limit 4 for update skip locked",
  })) {
    const samples=[];
    for(let i=0;i<6;i++){
      const [plan]=(await admin.query("explain (analyze,buffers,format json) "+query)).rows[0]["QUERY PLAN"];
      samples.push({ms:plan["Execution Time"],blocks:plan.Plan["Shared Hit Blocks"]+plan.Plan["Shared Read Blocks"]});
    }
    const median=samples.slice(1).sort((a,b)=>a.ms-b.ms)[2];
    console.log(name,median);
    assert.ok(Number.isFinite(median.ms));
  }
});
