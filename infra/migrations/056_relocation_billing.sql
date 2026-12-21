begin;

-- One paid relocation product funds one allocation. Subscription allocations
-- expire at the provider period boundary. Never grant the product marker itself.
create table cribwise_business.allocations(
 purchase_id uuid references cribwise_commerce.purchases on delete cascade,
 period_key timestamptz not null,
 grant_id uuid unique references cribwise_business.sponsored_entitlements on delete set null,
 primary key(purchase_id,period_key)
);
alter table cribwise_business.allocations enable row level security;
revoke all on cribwise_business.allocations from public,anon,authenticated,service_role;

create or replace function public.sponsor_cribwise_business_entitlement(
  p_organization_id uuid,p_account_id uuid,p_capability text,p_source_reference text,
  p_reason text,p_starts_at timestamptz default clock_timestamp(),
  p_expires_at timestamptz default null,p_included_units bigint default null,
  p_usage_period text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  result uuid;
  funding record;
  ref text:=btrim(p_source_reference);
  until_at timestamptz;
begin
  if not cribwise_business.has_role(p_organization_id,array['owner','manager','coordinator'])
    then raise exception 'Sponsorship administration unavailable'; end if;
  perform 1 from cribwise_commerce.organizations where id=p_organization_id for update;
  if p_account_id is not null and cribwise_business.member_role(p_account_id,p_organization_id) is null
    then raise exception 'Member unavailable'; end if;
  if p_capability is distinct from 'premium.assistant' or p_usage_period is distinct from 'month'
    or p_included_units is null or p_included_units not between 1 and 100
    or not exists(select from cribwise_commerce.usage_policies where capability=p_capability and usage_period=p_usage_period)
    then raise exception 'Invalid sponsored allowance'; end if;
  select g.id into result from cribwise_business.sponsored_entitlements se
    join cribwise_commerce.entitlement_grants g on g.id=se.grant_id
    where se.organization_id=p_organization_id and se.account_id is not distinct from p_account_id
    and g.source_reference=ref and g.capability=p_capability;
  if found then
    if not exists(select from cribwise_commerce.entitlement_grants where id=result
      and included_units=p_included_units and reason=btrim(p_reason)
      and (p_expires_at is null or expires_at=p_expires_at))
      then raise exception 'Sponsorship reference conflict'; end if;
    return result;
  end if;
  select u.id,coalesce(s.current_period_start,'epoch'::timestamptz) as period_key,
    coalesce(s.current_period_end,now()+interval '30 days') as deadline into funding
  from cribwise_commerce.purchases u
  join cribwise_commerce.prices pr on pr.id=u.price_id
  join cribwise_commerce.products product on product.id=pr.product_id
  left join cribwise_commerce.subscriptions s on s.purchase_id=u.id and s.organization_id=u.organization_id
    and u.billing_interval<>'one_time'
  where u.organization_id=p_organization_id and u.status='paid' and product.product_key='business_relocation'
    and (u.billing_interval='one_time' or (s.status='active' and s.current_period_start<=now() and s.current_period_end>now()))
    and not exists(select from cribwise_business.allocations a where a.purchase_id=u.id
      and a.period_key=coalesce(s.current_period_start,'epoch'::timestamptz))
  order by u.created_at,u.id limit 1 for update of u;
  if not found then raise exception 'Paid relocation required'; end if;
  until_at:=coalesce(p_expires_at,funding.deadline);
  if p_starts_at<now()-interval '5 minutes' or until_at>funding.deadline
    then raise exception 'Outside funded period'; end if;
  insert into cribwise_commerce.entitlement_grants(account_id,organization_id,capability,source,
    source_reference,reason,starts_at,expires_at,included_units,usage_period,granted_by)
  values(p_account_id,case when p_account_id is null then p_organization_id end,p_capability,'promotion',
    ref,btrim(p_reason),p_starts_at,until_at,p_included_units,p_usage_period,auth.uid()) returning id into result;
  insert into cribwise_business.sponsored_entitlements(grant_id,organization_id,account_id)
    values(result,p_organization_id,p_account_id);
  insert into cribwise_business.allocations values(funding.id,funding.period_key,result);
  return result;
end $$;

create function cribwise_business.stop_funding() returns trigger language plpgsql set search_path='' as $$
declare pid uuid;
begin
  if tg_table_name='purchases' then pid:=old.id; else pid:=old.purchase_id; end if;
  update cribwise_commerce.entitlement_grants set revoked_at=now() where revoked_at is null
    and id in (select grant_id from cribwise_business.allocations where purchase_id=pid);
  return old;
end $$;
revoke all on function cribwise_business.stop_funding() from public;
create trigger stop_purchase after update of status on cribwise_commerce.purchases
 for each row when (new.status<>'paid') execute function cribwise_business.stop_funding();
create trigger stop_subscription after update of status,current_period_start,current_period_end on cribwise_commerce.subscriptions
 for each row when (new.status<>'active' or old.current_period_start is distinct from new.current_period_start
   or new.current_period_end<old.current_period_end or new.current_period_end is null) execute function cribwise_business.stop_funding();
create trigger remove_purchase before delete on cribwise_commerce.purchases
 for each row execute function cribwise_business.stop_funding();
create trigger remove_subscription before delete on cribwise_commerce.subscriptions
 for each row execute function cribwise_business.stop_funding();

create function cribwise_business.require_business_checkout() returns trigger language plpgsql set search_path='' as $$
begin
  if new.organization_id is null and exists(select from cribwise_commerce.prices pr
    join cribwise_commerce.products p on p.id=pr.product_id
    where pr.id=new.price_id and p.product_key='business_relocation')
    then raise exception 'Organisation required'; end if;
  return new;
end $$;
revoke all on function cribwise_business.require_business_checkout() from public;
create trigger require_business_checkout before insert on cribwise_commerce.purchases
 for each row execute function cribwise_business.require_business_checkout();

-- An employee allocation belongs only to their personal usage ledger.
create or replace function public.reserve_cribwise_usage(
  p_capability text,p_request_key uuid,p_units bigint default 1,p_organization_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid:=(select auth.uid());
  policy cribwise_commerce.usage_policies;
  v_period_start timestamptz;
  v_period_end timestamptz;
  unlimited boolean;
  included numeric;
  allowance numeric;
  consumed numeric;
  reservation cribwise_commerce.usage_reservations;
begin
  if who is null or p_request_key is null or p_capability is null
    or p_capability !~ '^[a-z][a-z0-9_.:-]{1,99}$'
    or p_units is null or p_units not between 1 and 9007199254740991 then
    raise exception 'Invalid usage reservation'; end if;
  if p_organization_id is not null and not exists(
    select from cribwise_commerce.organization_members m
    join cribwise_commerce.organizations o on o.id=m.organization_id and o.disabled_at is null
    where m.organization_id=p_organization_id and m.account_id=who and m.status='active')
    then raise exception 'Organization unavailable'; end if;
  select * into policy from cribwise_commerce.usage_policies where capability=p_capability;
  if not found then raise exception 'Usage policy unavailable'; end if;
  if p_units>policy.max_reservation_units then raise exception 'Usage reservation exceeds operation limit'; end if;
  v_period_start:=date_trunc(policy.usage_period,clock_timestamp() at time zone 'UTC') at time zone 'UTC';
  v_period_end:=(v_period_start at time zone 'UTC'+case policy.usage_period
    when 'day' then interval '1 day' when 'month' then interval '1 month' else interval '1 year' end)
    at time zone 'UTC';
  perform pg_advisory_xact_lock(
    hashtext(coalesce(p_organization_id,who)::text),
    hashtext(p_capability||':'||v_period_start::text));
  select * into reservation from cribwise_commerce.usage_reservations r
    where r.account_id=who and r.organization_id is not distinct from p_organization_id
      and r.capability=p_capability and r.request_key=p_request_key for update;
  if found then
    if reservation.requested_units<>p_units or reservation.period_start<>v_period_start
      then raise exception 'Usage idempotency conflict'; end if;
    return jsonb_build_object('reservationId',reservation.id,'status',reservation.status,
      'periodStart',reservation.period_start,'periodEnd',reservation.period_end);
  end if;
  if not cribwise_commerce.has_capability_for(who,p_organization_id,p_capability)
    and policy.free_units=0 then raise exception 'Capability unavailable'; end if;
  select coalesce(bool_or(x.included_units is null),false),
    coalesce(sum(x.included_units),0)::bigint
    into unlimited,included
    from (
      select g.included_units from cribwise_commerce.entitlement_grants g
      where g.capability=p_capability and g.revoked_at is null
        and g.starts_at<=clock_timestamp() and (g.expires_at is null or g.expires_at>clock_timestamp())
        and ((g.account_id=who and (p_organization_id is null or not exists(
          select from cribwise_business.sponsored_entitlements se where se.grant_id=g.id))) or (p_organization_id is not null and g.organization_id=p_organization_id))
        and (g.usage_period is null or g.usage_period=policy.usage_period)
      union all
      select pc.included_units from cribwise_commerce.purchases u
      join cribwise_commerce.prices pr on pr.id=u.price_id
      join cribwise_commerce.product_capabilities pc on pc.product_id=pr.product_id
      where pc.capability=p_capability and u.status in ('paid','partially_refunded')
        and (u.account_id=who or (p_organization_id is not null and u.organization_id=p_organization_id))
        and (pc.usage_period is null or pc.usage_period=policy.usage_period)
      union all
      select pc.included_units from cribwise_commerce.subscriptions s
      join cribwise_commerce.purchases u on u.id=s.purchase_id
      join cribwise_commerce.prices pr on pr.id=s.price_id
      join cribwise_commerce.product_capabilities pc on pc.product_id=pr.product_id
      where pc.capability=p_capability and s.status in ('active','trialing')
        and u.status in ('paid','partially_refunded')
        and (s.current_period_end is null or s.current_period_end>clock_timestamp())
        and (s.account_id=who or (p_organization_id is not null and s.organization_id=p_organization_id))
        and (pc.usage_period is null or pc.usage_period=policy.usage_period)
    ) x;
  allowance:=policy.free_units::numeric+included;
  select coalesce(sum(r.requested_units),0) into consumed
    from cribwise_commerce.usage_reservations r
    where r.capability=p_capability and r.period_start=v_period_start
      and r.period_end=v_period_end and r.status in ('reserved','consumed')
      and (case when p_organization_id is null
        then r.account_id=who and r.organization_id is null
        else r.organization_id=p_organization_id end);
  if not unlimited and (consumed>allowance or p_units>allowance-consumed)
    then raise exception 'Usage allowance exceeded'; end if;
  insert into cribwise_commerce.usage_reservations(
    account_id,organization_id,capability,request_key,requested_units,period_start,period_end)
  values(who,p_organization_id,p_capability,p_request_key,p_units,v_period_start,v_period_end)
  returning * into reservation;
  return jsonb_build_object('reservationId',reservation.id,'status',reservation.status,
    'periodStart',reservation.period_start,'periodEnd',reservation.period_end);
end $$;
commit;
