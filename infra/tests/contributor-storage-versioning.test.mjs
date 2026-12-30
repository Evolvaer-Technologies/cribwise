import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { database, sql } from "./database.mjs";

test("contributor Storage bucket retains versions and delete markers", {
  timeout: 60000,
  skip: process.env.KW_SUPABASE_CI !== "1",
}, async t => {
  const { admin } = await database(t);
  const bucketName = "contributor-verification";
  const bucket = await admin.query("select versioning_status from storage.buckets where id=$1",[bucketName]);
  assert.deepEqual(bucket.rows,[{versioning_status:"ENABLED"}]);
  assert.ok(process.env.API_URL && process.env.SERVICE_ROLE_KEY,"Local Supabase Storage API credentials are required");
  await admin.query(`
    drop policy "community attachment read" on storage.objects;
    create policy "community attachment read" on storage.objects for select to authenticated
      using(bucket_id in ('community-property-photos','community-supporting-documents')
        and (owner_id=(select auth.uid()::text)
          or exists(select from kw_community.members m
            where m.account=(select auth.uid()) and m.moderator)));
    drop policy "contributor verification read" on storage.objects;
    create policy "contributor verification read" on storage.objects for select to authenticated
      using((bucket_id = 'contributor-verification'::text) AND
        ((owner_id = ( SELECT (auth.uid())::text AS uid)) OR
        ((COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb ->> 'role'::text), ''::text) = 'authenticated'::text)
        AND (COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb ->> 'aal'::text), ''::text) = 'aal2'::text)
        AND (COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb ->> 'is_anonymous'::text), ''::text) = 'false'::text)
        AND (EXISTS ( SELECT FROM jsonb_array_elements(COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb -> 'amr'::text), '[]'::jsonb)) m(value)
          WHERE (((m.value ->> 'method'::text) = 'totp'::text)
            AND ((((m.value ->> 'timestamp'::text))::numeric >= (EXTRACT(epoch FROM clock_timestamp()) - (600)::numeric))
              AND (((m.value ->> 'timestamp'::text))::numeric <= EXTRACT(epoch FROM clock_timestamp()))))))
        AND (EXISTS ( SELECT FROM cribwise_admin.permissions p
          WHERE ((p.account = auth.uid()) AND (p.capability = 'review'::text)
            AND (p.expires_at > clock_timestamp())))))));
    drop function public.cribwise_is_community_moderator();
    drop function public.cribwise_can_review_contributor_documents();
  `);
  await admin.query(sql("../recovery/105_storage_forward_repair.sql"));
  const repaired = await admin.query("select versioning_status from storage.buckets where id=$1",[bucketName]);
  assert.deepEqual(repaired.rows,[{versioning_status:"ENABLED"}]);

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
