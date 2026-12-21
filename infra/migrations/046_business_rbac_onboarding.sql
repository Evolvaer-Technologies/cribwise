begin;

create or replace function public.set_cribwise_business_member(
  p_organization_id uuid,p_account_id uuid,p_role text,p_status text
) returns void language plpgsql security definer set search_path='' as $$
declare
  actor_role text;
begin
  if p_organization_id is null or p_account_id is null
    or p_role not in ('owner','billing_admin','manager','coordinator','participant','member')
    or p_status not in ('active','revoked')
    then raise exception 'Invalid business membership'; end if;
  select cribwise_business.member_role(auth.uid(),p_organization_id) into actor_role;
  if actor_role is null then raise exception 'Business administration unavailable'; end if;
  if p_role='owner' and actor_role<> 'owner' then
    raise exception 'Owner role unavailable';
  end if;
  if p_role='billing_admin' and actor_role not in ('owner','billing_admin') then
    raise exception 'Billing administration unavailable';
  end if;
  if actor_role not in ('owner','billing_admin','manager')
    then raise exception 'Business administration unavailable'; end if;
  if p_role='billing_admin' and actor_role='manager' then
    raise exception 'Billing administration unavailable'; end if;
  insert into cribwise_commerce.organization_members(
    organization_id,account_id,role,status)
  values(p_organization_id,p_account_id,p_role,p_status)
  on conflict(organization_id,account_id) do update set
    role=excluded.role,status=excluded.status,updated_at=clock_timestamp();
end $$;
revoke all on function public.set_cribwise_business_member(uuid,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.set_cribwise_business_member(uuid,uuid,text,text)
  to authenticated;

create function public.list_cribwise_business_members(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'accountId',m.account_id,'role',m.role,'status',m.status,
    'createdAt',m.created_at,'updatedAt',m.updated_at)
    order by m.created_at,m.account_id),'[]'::jsonb)
  from cribwise_commerce.organization_members m
  join cribwise_commerce.organizations o on o.id=m.organization_id
  where m.organization_id=p_organization_id and o.disabled_at is null
    and cribwise_business.has_role(p_organization_id,array['owner','billing_admin','manager','coordinator'])
$$;
revoke all on function public.list_cribwise_business_members(uuid)
  from public,anon,authenticated;
grant execute on function public.list_cribwise_business_members(uuid)
  to authenticated;

create function public.activate_cribwise_business(p_organization_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  result uuid;
begin
  if not cribwise_business.has_role(p_organization_id,array['owner','manager'])
    then raise exception 'Business administration unavailable'; end if;
  update cribwise_business.organization_profiles
    set status='active',updated_at=clock_timestamp()
    where organization_id=p_organization_id
    returning organization_id into result;
  if result is null then raise exception 'Business organisation unavailable'; end if;
  return result;
end $$;
revoke all on function public.activate_cribwise_business(uuid)
  from public,anon,authenticated;
grant execute on function public.activate_cribwise_business(uuid)
  to authenticated;

commit;
