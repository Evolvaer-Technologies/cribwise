import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { database } from "./database.mjs";

test("contributor Storage bucket retains versions and delete markers", {
  timeout: 60000,
  skip: process.env.KW_SUPABASE_CI !== "1",
}, async t => {
  const { admin } = await database(t);
  const bucketName = "contributor-verification";
  const bucket = await admin.query("select versioning_status from storage.buckets where id=$1",[bucketName]);
  assert.deepEqual(bucket.rows,[{versioning_status:"ENABLED"}]);
  assert.ok(process.env.API_URL && process.env.SERVICE_ROLE_KEY,"Local Supabase Storage API credentials are required");

  const client = createClient(process.env.API_URL,process.env.SERVICE_ROLE_KEY,{
    auth:{persistSession:false,autoRefreshToken:false},
  });
  const storage = client.storage.from(bucketName);
  const path = `version-check-${randomUUID()}.pdf`;
  const upload = (body,upsert=false) => storage.upload(path,new Blob([body],{type:"application/pdf"}),{
    contentType:"application/pdf",upsert,
  });
  const first = await upload("first version");
  assert.equal(first.error,null);
  const second = await upload("second version",true);
  assert.equal(second.error,null);

  const listVersions = async () => {
    const result = await storage.listV2({
      prefix:path,exactMatch:true,noncurrentVersions:"include",deleteMarkers:"include",
    });
    assert.equal(result.error,null);
    return result.data.objects;
  };
  const beforeDelete = await listVersions();
  assert.equal(beforeDelete.length,2);
  assert.ok(beforeDelete.every(item => item.is_versioned && typeof item.version === "string"));

  const deleted = await storage.remove([path]);
  assert.equal(deleted.error,null);
  const afterDelete = await listVersions();
  assert.equal(afterDelete.length,3);
  assert.equal(afterDelete.filter(item => item.is_delete_marker).length,1);
  assert.equal(afterDelete.filter(item => item.is_versioned && !item.is_delete_marker).length,2);
});
