import test from "node:test";
import assert from "node:assert/strict";
import {deliverMobileAlert,preview} from "../workers/mobile-push.mjs";

test("push previews contain only generic content, with safe retry keys",async()=>{
  const db={query:async(_,args)=>{
    assert.deepEqual(args,["event"]);
    return {rows:["ios","android"].map(platform=>({platform,token:"secret",delivery:platform,title:"private"}))};
  }};
  const keys=[];
  const send=async({payload,idempotencyKey,platform})=>{
    keys.push(idempotencyKey);
    assert.doesNotMatch(JSON.stringify(payload),/secret|private|event/);
    assert.deepEqual(payload.aps?.alert ?? payload.notification,{title:"Kribwise",body:"An update is available."});
    if(platform==="android") throw Error("secret");
  };
  for(let i=0;i<2;i++) assert.deepEqual(await deliverMobileAlert(db,"event",send),{sent:1,failed:1});
  assert.deepEqual(keys,["event.ios","event.android","event.ios","event.android"]);
  assert.throws(()=>preview("other"));
});
