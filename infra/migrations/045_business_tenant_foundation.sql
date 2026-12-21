begin;

create schema cribwise_business;
revoke all on schema cribwise_business from public,anon,authenticated,service_role;

alter table cribwise_commerce.organization_members
  drop constraint organization_members_role_check;
alter table cribwise_commerce.organization_members
  add constraint organization_members_role_check
  check(role in ('owner','billing_admin','manager','coordinator','participant','member'));

create table cribwise_business.organization_profiles (
  organization_id uuid primary key references cribwise_commerce.organizations(id) on delete cascade,
  slug text not null unique check(slug ~ '^[a-z][a-z0-9-]{2,63}$'),
  legal_name text not null check(length(btrim(legal_name)) between 1 and 160),
  support_email text not null check(support_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  status text not null default 'draft' check(status in ('draft','active','suspended','closed')),
  verified_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check(status='active' or verified_at is null)
);
create index business_profiles_status on cribwise_business.organization_profiles(status,organization_id);
alter table cribwise_business.organization_profiles enable row level security;
revoke all on cribwise_business.organization_profiles
  from public,anon,authenticated,service_role;

create function cribwise_business.member_role(p_account uuid,p_organization uuid)
returns text language sql stable security definer set search_path='' as $$
  select m.role
  from cribwise_commerce.organization_members m
  join cribwise_commerce.organizations o on o.id=m.organization_id
  where m.account_id=p_account and m.organization_id=p_organization
    and m.status='active' and o.disabled_at is null
$$;
revoke all on function cribwise_business.member_role(uuid,uuid)
  from public,anon,authenticated,service_role;

create function cribwise_business.has_role(p_organization uuid,p_roles text[])
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(
    select from cribwise_commerce.organization_members m
    join cribwise_commerce.organizations o on o.id=m.organization_id
    where m.organization_id=p_organization and m.account_id=auth.uid()
      and m.status='active' and o.disabled_at is null and m.role=any(p_roles))
$$;
revoke all on function cribwise_business.has_role(uuid,text[])
  from public,anon,authenticated,service_role;

create function public.register_cribwise_business(
  p_name text,p_slug text,p_support_email text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  who uuid:=(select auth.uid());
  organization_id uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if length(btrim(p_name)) not between 1 and 160
    or p_slug is null or p_slug !~ '^[a-z][a-z0-9-]{2,63}$'
    or p_support_email is null
    or p_support_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    then raise exception 'Invalid business organisation'; end if;
  insert into cribwise_commerce.organizations(name)
    values(btrim(p_name)) returning id into organization_id;
  insert into cribwise_commerce.organization_members(
    organization_id,account_id,role,status)
    values(organization_id,who,'owner','active');
  insert into cribwise_business.organization_profiles(
    organization_id,slug,legal_name,support_email,status)
    values(organization_id,p_slug,btrim(p_name),lower(btrim(p_support_email)),'draft');
  return organization_id;
end $$;
revoke all on function public.register_cribwise_business(text,text,text)
  from public,anon,authenticated;
grant execute on function public.register_cribwise_business(text,text,text)
  to authenticated;

create function public.list_cribwise_business_organizations()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'organizationId',o.id,'name',o.name,'slug',p.slug,'legalName',p.legal_name,
    'supportEmail',p.support_email,'status',p.status,'role',m.role,'verifiedAt',p.verified_at)
    order by o.created_at desc,o.id),'[]'::jsonb)
  from cribwise_commerce.organization_members m
  join cribwise_commerce.organizations o on o.id=m.organization_id and o.disabled_at is null
  join cribwise_business.organization_profiles p on p.organization_id=o.id
  where m.account_id=auth.uid() and m.status='active'
$$;
revoke all on function public.list_cribwise_business_organizations()
  from public,anon,authenticated;
grant execute on function public.list_cribwise_business_organizations()
  to authenticated;

create function public.update_cribwise_business_profile(
  p_organization_id uuid,p_name text,p_support_email text,p_status text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  result uuid;
begin
  if not cribwise_business.has_role(p_organization_id,array['owner','manager'])
    then raise exception 'Business administration unavailable'; end if;
  if length(btrim(p_name)) not between 1 and 160
    or p_support_email is null
    or p_support_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or p_status not in ('draft','active','suspended','closed')
    then raise exception 'Invalid business organisation'; end if;
  update cribwise_commerce.organizations
    set name=btrim(p_name),disabled_at=case when p_status='closed' then clock_timestamp() else null end
    where id=p_organization_id
    returning id into result;
  update cribwise_business.organization_profiles
    set legal_name=btrim(p_name),support_email=lower(btrim(p_support_email)),
      status=p_status,updated_at=clock_timestamp()
    where organization_id=p_organization_id;
  return result;
end $$;
revoke all on function public.update_cribwise_business_profile(uuid,text,text,text)
  from public,anon;
grant execute on function public.update_cribwise_business_profile(uuid,text,text,text)
  to authenticated;

commit;
