begin;

do $repair$
declare
  bucket storage.buckets;
  policy pg_catalog.pg_policies;
  helper pg_catalog.pg_proc;
  community_policy_old constant text :=
    $legacy$((bucket_id = ANY (ARRAY['community-property-photos'::text, 'community-supporting-documents'::text])) AND ((owner_id = ( SELECT (auth.uid())::text AS uid)) OR (EXISTS ( SELECT FROM kw_community.members m WHERE ((m.account = ( SELECT auth.uid() AS uid)) AND m.moderator)))))$legacy$;
  community_policy_new constant text :=
    $fixed$((bucket_id = ANY (ARRAY['community-property-photos'::text, 'community-supporting-documents'::text])) AND ((owner_id = ( SELECT (auth.uid())::text AS uid)) OR cribwise_is_community_moderator()))$fixed$;
  verification_policy_old constant text :=
    $legacy$((bucket_id = 'contributor-verification'::text) AND ((owner_id = ( SELECT (auth.uid())::text AS uid)) OR ((COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb ->> 'role'::text), ''::text) = 'authenticated'::text) AND (COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb ->> 'aal'::text), ''::text) = 'aal2'::text) AND (COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb ->> 'is_anonymous'::text), ''::text) = 'false'::text) AND (EXISTS ( SELECT FROM jsonb_array_elements(COALESCE(((NULLIF(current_setting('request.jwt.claims'::text, true), ''::text))::jsonb -> 'amr'::text), '[]'::jsonb)) m(value) WHERE (((m.value ->> 'method'::text) = 'totp'::text) AND ((((m.value ->> 'timestamp'::text))::numeric >= (EXTRACT(epoch FROM clock_timestamp()) - (600)::numeric)) AND (((m.value ->> 'timestamp'::text))::numeric <= EXTRACT(epoch FROM clock_timestamp())))))) AND (EXISTS ( SELECT FROM cribwise_admin.permissions p WHERE ((p.account = auth.uid()) AND (p.capability = 'review'::text) AND (p.expires_at > clock_timestamp())))))))$legacy$;
  verification_policy_new constant text :=
    $fixed$((bucket_id = 'contributor-verification'::text) AND ((owner_id = ( SELECT (auth.uid())::text AS uid)) OR cribwise_can_review_contributor_documents()))$fixed$;
begin
  if to_regclass('kw_community.contributor_roles') is null
    or to_regclass('kw_community.listing_contributor_claims') is null
    or to_regclass('kw_community.contributor_role_requests') is null
    or to_regprocedure('kw_community.cribwise_community_read_v104(jsonb)') is null
    or to_regprocedure('public.cribwise_community_read(jsonb)') is null
    or to_regprocedure('public.cribwise_set_contributor_role(text,uuid)') is null
  then raise exception 'Contributor schema is not in the expected completed-105 state'; end if;

  if exists(
    select from pg_catalog.pg_class c
    where c.oid in (
      'kw_community.contributor_roles'::regclass,
      'kw_community.listing_contributor_claims'::regclass,
      'kw_community.contributor_role_requests'::regclass)
      and not c.relrowsecurity)
  then raise exception 'Contributor row-level security is disabled'; end if;

  if not exists(select from information_schema.columns
    where table_schema='storage' and table_name='buckets' and column_name='versioning_status')
  then raise exception 'Supabase Storage versioning is unavailable'; end if;
  select * into bucket from storage.buckets where id='contributor-verification' for update;
  if not found or bucket.public is distinct from false
    or bucket.file_size_limit is distinct from 8388608
    or bucket.allowed_mime_types is distinct from
      array['application/pdf','image/jpeg','image/png','image/webp','image/avif']::text[]
    or (
      bucket.versioning_status is distinct from 'DISABLED'
      and bucket.versioning_status is distinct from 'ENABLED'
    )
  then raise exception 'Unexpected contributor verification bucket configuration'; end if;
  if bucket.versioning_status='DISABLED' and exists(
    select from storage.objects where bucket_id='contributor-verification')
  then raise exception 'Contributor bucket contains objects; inspect retention before enabling versioning'; end if;

  select * into helper from pg_catalog.pg_proc
    where oid=to_regprocedure('public.cribwise_is_community_moderator()');
  if not found then
    execute $function$
      create function public.cribwise_is_community_moderator() returns boolean
      language sql stable security definer set search_path='' as $body$
        select auth.uid() is not null and exists(
          select from kw_community.members m where m.account=auth.uid() and m.moderator
        )
      $body$
    $function$;
  elsif not helper.prosecdef or helper.provolatile <> 's'
    or helper.proowner is distinct from (select oid from pg_catalog.pg_roles where rolname='postgres')
    or helper.proconfig is distinct from array['search_path=""']
    or btrim(regexp_replace(helper.prosrc, '\s+', ' ', 'g')) is distinct from
      'select auth.uid() is not null and exists( select from kw_community.members m where m.account=auth.uid() and m.moderator )'
  then raise exception 'Unexpected community moderator helper; stop and investigate'; end if;

  select * into helper from pg_catalog.pg_proc
    where oid=to_regprocedure('public.cribwise_can_review_contributor_documents()');
  if not found then
    execute $function$
      create function public.cribwise_can_review_contributor_documents() returns boolean
      language plpgsql volatile security definer set search_path='' as $body$
      begin
        perform cribwise_admin.authorize('review');
        return true;
      exception when insufficient_privilege then
        return false;
      end
      $body$
    $function$;
  elsif not helper.prosecdef or helper.provolatile <> 'v'
    or helper.proowner is distinct from (select oid from pg_catalog.pg_roles where rolname='postgres')
    or helper.proconfig is distinct from array['search_path=""']
    or btrim(regexp_replace(helper.prosrc, '\s+', ' ', 'g')) is distinct from
      'begin perform cribwise_admin.authorize(''review''); return true; exception when insufficient_privilege then return false; end'
  then raise exception 'Unexpected contributor document reviewer helper; stop and investigate'; end if;

  select * into policy from pg_catalog.pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='community attachment read';
  if not found or policy.roles <> array['authenticated']::name[]
    or policy.cmd <> 'SELECT' or policy.permissive <> 'PERMISSIVE'
    or policy.with_check is not null
    or (
      regexp_replace(policy.qual, '\s+', ' ', 'g') is distinct from community_policy_old
      and regexp_replace(policy.qual, '\s+', ' ', 'g') is distinct from community_policy_new
    )
  then raise exception 'Unexpected community attachment read policy; stop and investigate (roles %, command %, permissive %, check %, old %, current %)',
    policy.roles=array['authenticated']::name[],policy.cmd='SELECT',
    policy.permissive='PERMISSIVE',policy.with_check is null,
    regexp_replace(policy.qual, '\s+', ' ', 'g')=community_policy_old,
    regexp_replace(policy.qual, '\s+', ' ', 'g')=community_policy_new; end if;

  select * into policy from pg_catalog.pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='contributor verification read';
  if not found or policy.roles <> array['authenticated']::name[]
    or policy.cmd <> 'SELECT' or policy.permissive <> 'PERMISSIVE'
    or policy.with_check is not null
    or (
      regexp_replace(policy.qual, '\s+', ' ', 'g') is distinct from verification_policy_old
      and regexp_replace(policy.qual, '\s+', ' ', 'g') is distinct from verification_policy_new
    )
  then raise exception 'Unexpected contributor verification read policy; stop and investigate'; end if;

  select * into policy from pg_catalog.pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='contributor verification uploads disabled';
  if not found or policy.roles <> array['public']::name[]
    or policy.cmd <> 'INSERT' or policy.permissive <> 'RESTRICTIVE'
    or policy.qual is not null
    or regexp_replace(policy.with_check, '\s+', ' ', 'g') is distinct from
      '(bucket_id <> ''contributor-verification''::text)'
  then raise exception 'Unexpected contributor upload restriction; stop and investigate'; end if;

  if regexp_replace((
    select qual from pg_catalog.pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='community attachment read'
  ), '\s+', ' ', 'g')=community_policy_old then
    execute 'drop policy "community attachment read" on storage.objects';
    execute 'create policy "community attachment read" on storage.objects for select to authenticated
      using(bucket_id in (''community-property-photos'',''community-supporting-documents'')
        and (owner_id=(select auth.uid()::text)
          or public.cribwise_is_community_moderator()))';
  end if;

  if regexp_replace((
    select qual from pg_catalog.pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='contributor verification read'
  ), '\s+', ' ', 'g')=verification_policy_old then
    execute 'drop policy "contributor verification read" on storage.objects';
    execute 'create policy "contributor verification read" on storage.objects for select to authenticated
      using(bucket_id=''contributor-verification''
        and (owner_id=(select auth.uid()::text)
          or public.cribwise_can_review_contributor_documents()))';
  end if;

  update storage.buckets set versioning_status='ENABLED'
    where id='contributor-verification';
end
$repair$;

revoke all on function public.cribwise_is_community_moderator()
  from public,anon,authenticated,service_role;
grant execute on function public.cribwise_is_community_moderator() to authenticated;
revoke all on function public.cribwise_can_review_contributor_documents()
  from public,anon,authenticated,service_role;
grant execute on function public.cribwise_can_review_contributor_documents() to authenticated;

commit;
