-- Emergency recovery for the specific partial-105 state documented below.
-- Review before use; this is not a migration or a complete feature rollback.
-- Community posts will not carry landlord/agent or verification badges. Consider
-- suspending new contributions until role disclosure is restored.
-- Before an authorized production change, capture the current function
-- definitions and permissions and confirm a tested database backup exists.
-- Run this whole script, not a selection. Afterwards check public and signed-in
-- community reads and the Reports access restriction. Do not rerun migration 105.
-- If verification fails, investigate using the captured definitions and backup;
-- do not restore the broken reader blindly.
begin;

do $$
declare
  previous_reader pg_catalog.pg_proc;
  current_reader pg_catalog.pg_proc;
begin
  if to_regclass('kw_community.contributor_roles') is not null
    or to_regclass('kw_community.listing_contributor_claims') is not null
  then raise exception 'Unexpected contributor tables; stop and investigate'; end if;

  select * into previous_reader from pg_catalog.pg_proc
    where oid=to_regprocedure('kw_community.cribwise_community_read_v104(jsonb)');
  if not found or not previous_reader.prosecdef
    or btrim(regexp_replace(previous_reader.prosrc, '\s+', ' ', 'g')) is distinct from
      'begin if p_query->>''tab''=''Reports'' then raise insufficient_privilege; end if; return cribwise_admin.cribwise_community_read(p_query); end'
  then raise exception 'Unexpected previous community reader; stop and investigate'; end if;

  select * into current_reader from pg_catalog.pg_proc
    where oid=to_regprocedure('public.cribwise_community_read(jsonb)');
  if not found or not current_reader.prosecdef
    or current_reader.proowner <> previous_reader.proowner
    or position('kw_community.cribwise_community_read_v104' in current_reader.prosrc)=0
    or position('kw_community.contributor_roles' in current_reader.prosrc)=0
  then raise exception 'Unexpected current community reader; stop and investigate'; end if;
end $$;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  return kw_community.cribwise_community_read_v104(p_query);
end $$;

commit;
