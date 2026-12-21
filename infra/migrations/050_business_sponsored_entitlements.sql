begin;

create table cribwise_business.sponsored_entitlements (
  grant_id uuid primary key references cribwise_commerce.entitlement_grants(id) on delete cascade,
  organization_id uuid not null references cribwise_commerce.organizations(id) on delete cascade,
  account_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  unique(organization_id,grant_id)
);
create index business_sponsors_org on cribwise_business.sponsored_entitlements(organization_id,account_id);
alter table cribwise_business.sponsored_entitlements enable row level security;
revoke all on cribwise_business.sponsored_entitlements
  from public,anon,authenticated,service_role;

create function public.sponsor_cribwise_business_entitlement(
  p_organization_id uuid,p_account_id uuid,p_capability text,p_source_reference text,
  p_reason text,p_starts_at timestamptz default clock_timestamp(),
  p_expires_at timestamptz default null,p_included_units bigint default null,
  p_usage_period text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  result uuid;
begin
  if not cribwise_business.has_role(p_organization_id,array['owner','manager','coordinator'])
    then raise exception 'Sponsorship administration unavailable'; end if;
  if p_capability is null or p_capability !~ '^[a-z][a-z0-9_.:-]{1,99}$'
    or length(btrim(p_source_reference)) not between 1 and 160
    or length(btrim(p_reason)) not between 1 and 300
    or p_starts_at is null or (p_expires_at is not null and p_expires_at<=p_starts_at)
    or (p_included_units is not null and p_included_units not between 0 and 9007199254740991)
    or (p_included_units is null)<>(p_usage_period is null)
    or (p_usage_period is not null and p_usage_period not in ('day','month','year'))
    then raise exception 'Invalid sponsored entitlement'; end if;
  if p_account_id is not null and not exists(
    select from cribwise_commerce.organization_members m
    where m.organization_id=p_organization_id and m.account_id=p_account_id
      and m.status='active' and m.role in ('participant','member','coordinator','manager','owner'))
    then raise exception 'Sponsored account is not an active organisation member'; end if;
  if p_usage_period is not null and exists(
    select from cribwise_commerce.usage_policies u
    where u.capability=p_capability and u.usage_period<>p_usage_period)
    then raise exception 'Usage period conflicts with capability policy'; end if;
  insert into cribwise_commerce.entitlement_grants(
    account_id,organization_id,capability,source,source_reference,reason,
    starts_at,expires_at,included_units,usage_period,granted_by)
  values(p_account_id,case when p_account_id is null then p_organization_id else null end,p_capability,'promotion',
    btrim(p_source_reference),btrim(p_reason),p_starts_at,p_expires_at,
    p_included_units,p_usage_period,auth.uid())
  on conflict do nothing
  returning id into result;
  if result is null then
    select g.id into result
    from cribwise_commerce.entitlement_grants g
    where g.account_id is not distinct from p_account_id
      and g.organization_id is not distinct from p_organization_id
      and g.capability=p_capability and g.source='promotion'
      and g.source_reference=btrim(p_source_reference);
  end if;
  insert into cribwise_business.sponsored_entitlements(grant_id,organization_id,account_id)
  values(result,p_organization_id,p_account_id)
  on conflict do nothing;
  return result;
end $$;
revoke all on function public.sponsor_cribwise_business_entitlement(uuid,uuid,text,text,text,timestamptz,timestamptz,bigint,text)
  from public,anon,authenticated;
grant execute on function public.sponsor_cribwise_business_entitlement(uuid,uuid,text,text,text,timestamptz,timestamptz,bigint,text)
  to authenticated;

create function public.revoke_cribwise_business_sponsorship(p_grant_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  organization_id uuid;
begin
  select s.organization_id into organization_id
  from cribwise_business.sponsored_entitlements s
  where s.grant_id=p_grant_id;
  if organization_id is null or not cribwise_business.has_role(
    organization_id,array['owner','manager','coordinator'])
    then raise exception 'Sponsorship unavailable'; end if;
  update cribwise_commerce.entitlement_grants g
  set revoked_at=coalesce(g.revoked_at,clock_timestamp())
  where id=p_grant_id and revoked_at is null;
  return found;
end $$;
revoke all on function public.revoke_cribwise_business_sponsorship(uuid)
  from public,anon,authenticated;
grant execute on function public.revoke_cribwise_business_sponsorship(uuid)
  to authenticated;

create function public.list_cribwise_business_sponsorships(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'grantId',g.id,'accountId',g.account_id,'capability',g.capability,
    'sourceReference',g.source_reference,'reason',g.reason,'startsAt',g.starts_at,
    'expiresAt',g.expires_at,'includedUnits',g.included_units,'usagePeriod',g.usage_period,
    'revokedAt',g.revoked_at)
    order by g.created_at desc,g.id),'[]'::jsonb)
  from cribwise_business.sponsored_entitlements s
  join cribwise_commerce.entitlement_grants g on g.id=s.grant_id
  where s.organization_id=p_organization_id and g.source='promotion'
    and cribwise_business.has_role(p_organization_id,array['owner','manager','coordinator'])
$$;
revoke all on function public.list_cribwise_business_sponsorships(uuid)
  from public,anon,authenticated;
grant execute on function public.list_cribwise_business_sponsorships(uuid)
  to authenticated;

commit;
