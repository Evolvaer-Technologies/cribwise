// No connection string or existing cluster is accepted. All paths are synthetic.
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync} from "node:fs";
import {Client} from "pg";
import EmbeddedPostgres from "embedded-postgres";
import {sql} from "./database.mjs";

test("recover a migrated database to the pre-incident WAL marker", {timeout:90000}, async t=>{
  const root=mkdtempSync("/tmp/kw-dr-");
  const password=randomUUID();
  const wal=root+"/archive";
  mkdirSync(wal);
  let server, client;
  async function stop(){
    await client?.end();
    client=undefined;
    await server?.stop();
    server=undefined;
  }
  t.after(async()=>{await stop(); rmSync(root,{recursive:true,force:true});});
  function copyCluster(source, destination){
    const directory=root+"/"+destination;
    cpSync(root+"/"+source,directory,{recursive:true});
    // PostgreSQL checks the data directory mode before starting recovery.
    chmodSync(directory,0o700);
    assert.equal(statSync(directory).mode & 0o7777,0o700,destination+" must be owner-only");
  }
  async function start(name,init=false,restore=false){
    const databaseDir=root+"/"+name;
    const settings=restore ? [
      "restore_command=cp "+wal+"/%f %p",
      "recovery_target_name=kw_before_loss","recovery_target_action=promote",
    ] : ["archive_mode=on","archive_command=test ! -f "+wal+"/%f && cp %p "+wal+"/%f"];
    server=new EmbeddedPostgres({databaseDir,password,user:"postgres",port:5432,persistent:true,
      autoRehydrateSymlinks:true,postgresFlags:["-k",root,"-h","",...settings.flatMap(x=>["-c",x])],
      onLog:line=>{if(/FATAL|PANIC/.test(line)) console.error("Recovery server failed",line.slice(0,150));}});
    if(init) await server.initialise();
    await server.start();
    client=new Client({host:root,port:5432,database:"postgres",user:"postgres",password,ssl:false,statement_timeout:10000});
    await client.connect();
  }
  await start("source",true);
  await client.query(sql("./local.sql"));
  await client.query(sql("./supabase/00000000000001-auth-schema.sql"));
  const migrations=readdirSync(new URL("../migrations/",import.meta.url)).filter(x=>x.endsWith(".sql")).sort();
  for(const file of migrations.filter(x=>x<"098")) await client.query(sql("../migrations/"+file));
  const legacy="select * from kw_community.claim_extractions(1)";
  const fields=async()=> (await client.query(legacy)).fields.map(f=>[f.name,f.dataTypeID]);
  const definition=async()=> (await client.query(
    "select pg_get_functiondef('kw_community.claim_extractions(integer)'::regprocedure) as body"
  )).rows[0].body;
  const previous=await definition();
  const before=await fields();
  await stop();
  copyCluster("source","base");
  await start("source");
  for(const file of migrations.filter(x=>x>="098")) await client.query(sql("../migrations/"+file));
  assert.deepEqual(await fields(),before);
  const migrated=await definition();
  assert.notEqual(migrated,previous);
  const id=randomUUID();
  await client.query("insert into auth.users(id) values($1)",[id]);
  await client.query("select pg_create_restore_point('kw_before_loss')");
  await client.query("delete from auth.users where id=$1",[id]);
  assert.equal((await client.query("select id from auth.users")).rowCount,0);
  await client.query("select pg_switch_wal()");
  await stop();
  const began=performance.now();
  copyCluster("base","recovered");
  writeFileSync(root+"/recovered/recovery.signal","");
  await start("recovered",false,true);
  assert.equal((await client.query("select id from auth.users where id=$1",[id])).rowCount,1);
  assert.deepEqual(await fields(),before);
  assert.equal(await definition(),migrated);
  const result=await client.query("select pg_is_in_recovery() as standby,has_table_privilege('anon','auth.users','select') as exposed, to_regclass('cribwise_admin.rollouts') is not null as flags");
  assert.deepEqual(result.rows,[{standby:false,exposed:false,flags:true}]);
  console.log({restoreAndVerifyMs:Math.round(performance.now()-began),migrations:migrations.length});
  await stop();
  await start("base");
  assert.equal(await definition(),previous);
  assert.deepEqual(await fields(),before);
  assert.equal((await client.query("select id from auth.users")).rowCount,0);
});
