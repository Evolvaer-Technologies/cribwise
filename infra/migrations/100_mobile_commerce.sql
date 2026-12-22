begin;
-- Only the dedicated server verifier may refresh the short-lived store grant.
create function public.verify_cribwise_store_access(p_account uuid,p_until timestamptz,p_checked timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
declare stamp timestamptz:=clock_timestamp();
begin
  if p_account is null or p_checked is null or p_checked not between stamp-interval '1 minute' and stamp+interval '10 seconds'
    then raise exception 'Invalid verification'; end if;
  perform pg_advisory_xact_lock(2523,hashtext(p_account::text));
  if exists(select from cribwise_commerce.entitlement_grants where account_id=p_account
    and capability='living.plus' and source='manual' and source_reference='mobile.store.v1' and starts_at>=p_checked)
    then return false; end if;
  insert into cribwise_commerce.entitlement_grants(account_id,capability,source,source_reference,reason,starts_at,expires_at,revoked_at)
    values(p_account,'living.plus','manual','mobile.store.v1','Verified native subscription',p_checked,
      case when p_until>greatest(stamp,p_checked) then least(p_until,stamp+interval '1 hour') else null end,
      case when p_until>greatest(stamp,p_checked) then null else stamp end)
    on conflict ((coalesce(account_id,'00000000-0000-0000-0000-000000000000'::uuid)),
      (coalesce(organization_id,'00000000-0000-0000-0000-000000000000'::uuid)),capability,source,source_reference)
    do update set starts_at=excluded.starts_at, expires_at=excluded.expires_at,revoked_at=excluded.revoked_at;
  return true;
end $$;
revoke all on function public.verify_cribwise_store_access(uuid,timestamptz,timestamptz)
  from public,anon,authenticated,service_role;
commit;
