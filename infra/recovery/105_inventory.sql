-- Read-only schema inventory for the interrupted contributor migration.
-- Run the entire query. It does not read user rows or Storage object names.
-- Review output before sharing: function and policy definitions may contain
-- environment-specific information. Do not include credentials or user data.
-- The estimated row counts can be stale and are not proof that tables are empty.
with routines as (
  select n.nspname as schema_name, p.proname as name,
    pg_catalog.pg_get_function_identity_arguments(p.oid) as arguments,
    pg_catalog.pg_get_userbyid(p.proowner) as owner,
    p.prosecdef as security_definer, p.proconfig as configuration,
    p.proacl::text as acl, pg_catalog.pg_get_functiondef(p.oid) as definition
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where p.prokind='f' and (
    (n.nspname='public' and p.proname in (
      'cribwise_community_read','cribwise_community_read_v104',
      'cribwise_set_contributor_role','cribwise_contributor_profile',
      'cribwise_request_contributor_role','cribwise_request_contributor_verification',
      'cribwise_verified_listing_ids','cribwise_admin_contributor_verification',
      'cribwise_admin_contributor_role','cribwise_can_review_contributor_documents',
      'cribwise_is_community_moderator'))
    or (n.nspname='kw_community' and p.proname in (
      'cribwise_community_read_v104','capture_signup_contributor_role',
      'guard_contributor_document_reference','contributor_documents_block_deletion',
      'guard_contributor_document_deletion'))
    or (n.nspname='private' and p.proname='process_cribwise_account_deletions')
  )
), relations as (
  select n.nspname as schema_name, c.relname as name, c.relkind as kind,
    pg_catalog.pg_get_userbyid(c.relowner) as owner, c.relrowsecurity as rls,
    c.relforcerowsecurity as force_rls, c.relacl::text as acl,
    c.reltuples as estimated_rows
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where (n.nspname='kw_community' and c.relname in (
      'contributor_roles','listing_contributor_claims','contributor_role_requests'))
    or (n.nspname='storage' and c.relname in ('buckets','objects'))
    or (n.nspname='supabase_migrations' and c.relname='schema_migrations')
), columns as (
  select n.nspname as schema_name,c.relname as relation_name,a.attname as name,
    pg_catalog.format_type(a.atttypid,a.atttypmod) as type, a.attnotnull as not_null,
    pg_catalog.pg_get_expr(d.adbin,d.adrelid) as default_expression
  from pg_catalog.pg_attribute a
  join pg_catalog.pg_class c on c.oid=a.attrelid
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  left join pg_catalog.pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
  where n.nspname='kw_community' and c.relname in (
      'contributor_roles','listing_contributor_claims','contributor_role_requests')
    and a.attnum>0 and not a.attisdropped
), constraints as (
  select n.nspname as schema_name,c.relname as relation_name,k.conname as name,
    pg_catalog.pg_get_constraintdef(k.oid) as definition
  from pg_catalog.pg_constraint k
  join pg_catalog.pg_class c on c.oid=k.conrelid
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='kw_community' and c.relname in (
    'contributor_roles','listing_contributor_claims','contributor_role_requests')
), indexes as (
  select schemaname as schema_name,tablename as relation_name,indexname as name,indexdef as definition
  from pg_catalog.pg_indexes
  where schemaname='kw_community' and tablename in (
    'contributor_roles','listing_contributor_claims','contributor_role_requests')
), triggers as (
  select n.nspname as schema_name,c.relname as relation_name,t.tgname as name,
    t.tgenabled as enabled,pg_catalog.pg_get_triggerdef(t.oid) as definition
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid=t.tgrelid
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where not t.tgisinternal and (
    (n.nspname='auth' and c.relname='users' and t.tgname in (
      'capture_signup_contributor_role','guard_contributor_document_deletion'))
    or (n.nspname='kw_community' and c.relname in (
      'contributor_roles','listing_contributor_claims','contributor_role_requests')))
), policies as (
  select schemaname as schema_name,tablename as relation_name,policyname as name,
    permissive,roles,cmd,qual,with_check
  from pg_catalog.pg_policies
  where (schemaname='storage' and tablename='objects')
    or (schemaname='kw_community' and tablename in (
      'contributor_roles','listing_contributor_claims','contributor_role_requests'))
)
select pg_catalog.jsonb_build_object(
  'routines',coalesce((select pg_catalog.jsonb_agg(to_jsonb(r) order by schema_name,name,arguments) from routines r),'[]'::jsonb),
  'relations',coalesce((select pg_catalog.jsonb_agg(to_jsonb(r) order by schema_name,name) from relations r),'[]'::jsonb),
  'columns',coalesce((select pg_catalog.jsonb_agg(to_jsonb(c) order by schema_name,relation_name,name) from columns c),'[]'::jsonb),
  'constraints',coalesce((select pg_catalog.jsonb_agg(to_jsonb(c) order by schema_name,relation_name,name) from constraints c),'[]'::jsonb),
  'indexes',coalesce((select pg_catalog.jsonb_agg(to_jsonb(i) order by schema_name,relation_name,name) from indexes i),'[]'::jsonb),
  'triggers',coalesce((select pg_catalog.jsonb_agg(to_jsonb(t) order by schema_name,relation_name,name) from triggers t),'[]'::jsonb),
  'policies',coalesce((select pg_catalog.jsonb_agg(to_jsonb(p) order by schema_name,relation_name,name) from policies p),'[]'::jsonb),
  'contributor_bucket',coalesce((
    select pg_catalog.jsonb_build_object(
      'id',b.id,'public',b.public,'file_size_limit',b.file_size_limit,
      'allowed_mime_types',b.allowed_mime_types,
      'versioning_status',to_jsonb(b)->'versioning_status'
    ) from storage.buckets b where b.id='contributor-verification'
  ),'null'::jsonb),
  'contributor_bucket_has_objects',coalesce((
    select exists(select from storage.objects where bucket_id='contributor-verification')
  ),false)
) as inventory;
