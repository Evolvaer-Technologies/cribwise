begin;

create schema cribwise_commerce;
revoke all on schema cribwise_commerce from public,anon,authenticated,service_role;

create table cribwise_commerce.products (
  id uuid primary key default gen_random_uuid(),
  product_key text not null unique check(product_key ~ '^[a-z][a-z0-9_-]{1,63}$'),
  name text not null check(length(btrim(name)) between 1 and 100),
  description text not null check(length(btrim(description)) between 1 and 500),
  contract_version text not null default 'kw1701.1' check(contract_version='kw1701.1'),
  active boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table cribwise_commerce.prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references cribwise_commerce.products(id) on delete cascade,
  provider text not null default 'stripe' check(provider='stripe'),
  provider_price_id text not null unique check(provider_price_id ~ '^price_[A-Za-z0-9]+$'),
  amount_minor bigint not null check(amount_minor between 1 and 9007199254740991),
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  billing_interval text not null check(billing_interval in ('one_time','month','year')),
  interval_count integer not null default 1 check(interval_count between 1 and 12),
  terms_version text not null check(length(btrim(terms_version)) between 1 and 80),
  terms_text text not null check(length(btrim(terms_text)) between 1 and 2000),
  active boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check(billing_interval<>'one_time' or interval_count=1)
);
create index commerce_prices_catalogue on cribwise_commerce.prices(product_id,amount_minor)
  where active;

create table cribwise_commerce.product_capabilities (
  product_id uuid not null references cribwise_commerce.products(id) on delete cascade,
  capability text not null check(capability ~ '^[a-z][a-z0-9_.:-]{1,99}$'),
  included_units bigint check(included_units is null or included_units between 0 and 9007199254740991),
  usage_period text check(usage_period is null or usage_period in ('day','month','year')),
  primary key(product_id,capability),
  check((included_units is null)=(usage_period is null))
);

create table cribwise_commerce.usage_policies (
  capability text primary key check(capability ~ '^[a-z][a-z0-9_.:-]{1,99}$'),
  free_units bigint not null default 0 check(free_units between 0 and 9007199254740991),
  usage_period text not null check(usage_period in ('day','month','year')),
  max_reservation_units bigint not null default 100000
    check(max_reservation_units between 1 and 9007199254740991),
  updated_at timestamptz not null default clock_timestamp()
);

create table cribwise_commerce.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(btrim(name)) between 1 and 160),
  created_at timestamptz not null default clock_timestamp(),
  disabled_at timestamptz
);
create table cribwise_commerce.organization_members (
  organization_id uuid not null references cribwise_commerce.organizations(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  role text not null check(role in ('owner','billing_admin','member')),
  status text not null default 'active' check(status in ('active','revoked')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(organization_id,account_id)
);
create index commerce_memberships_account on cribwise_commerce.organization_members(account_id,organization_id)
  where status='active';

create table cribwise_commerce.purchases (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references cribwise_commerce.organizations(id) on delete cascade,
  price_id uuid not null references cribwise_commerce.prices(id) on delete restrict,
  request_key uuid not null,
  status text not null default 'pending'
    check(status in ('pending','checkout_pending','paid','partially_refunded','refunded','failed','cancelled')),
  provider text not null default 'stripe' check(provider='stripe'),
  provider_checkout_session text unique,
  provider_payment_intent text,
  amount_minor bigint not null check(amount_minor between 1 and 9007199254740991),
  refunded_minor bigint not null default 0 check(refunded_minor between 0 and amount_minor),
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  billing_interval text not null check(billing_interval in ('one_time','month','year')),
  interval_count integer not null check(interval_count between 1 and 12),
  terms_version text not null check(length(terms_version) between 1 and 80),
  terms_accepted_at timestamptz not null,
  last_provider_event_created_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(account_id,request_key),
  check(billing_interval<>'one_time' or interval_count=1)
);
create index commerce_purchases_account on cribwise_commerce.purchases(account_id,created_at desc);
create index commerce_purchases_org on cribwise_commerce.purchases(organization_id,created_at desc)
  where organization_id is not null;
create unique index commerce_purchases_payment_intent on cribwise_commerce.purchases(provider_payment_intent)
  where provider_payment_intent is not null;

create table cribwise_commerce.subscriptions (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references cribwise_commerce.purchases(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references cribwise_commerce.organizations(id) on delete cascade,
  price_id uuid not null references cribwise_commerce.prices(id) on delete restrict,
  provider text not null default 'stripe' check(provider='stripe'),
  provider_subscription_id text not null unique
    check(provider_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
  provider_customer_id text check(provider_customer_id is null or provider_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  status text not null check(status in (
    'incomplete','incomplete_expired','trialing','active','past_due','canceled','unpaid','paused')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  last_provider_event_created_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check(current_period_end is null or current_period_start is null or current_period_end>current_period_start)
);
create index commerce_subscriptions_account on cribwise_commerce.subscriptions(account_id,status);
create index commerce_subscriptions_org on cribwise_commerce.subscriptions(organization_id,status)
  where organization_id is not null;

create table cribwise_commerce.entitlement_grants (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references auth.users(id) on delete cascade,
  organization_id uuid references cribwise_commerce.organizations(id) on delete cascade,
  capability text not null check(capability ~ '^[a-z][a-z0-9_.:-]{1,99}$'),
  source text not null check(source in ('promotion','manual')),
  source_reference text not null check(length(btrim(source_reference)) between 1 and 160),
  reason text not null check(length(btrim(reason)) between 1 and 300),
  starts_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz,
  included_units bigint check(included_units is null or included_units between 0 and 9007199254740991),
  usage_period text check(usage_period is null or usage_period in ('day','month','year')),
  granted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check((account_id is null)<>(organization_id is null)),
  check(expires_at is null or expires_at>starts_at),
  check((included_units is null)=(usage_period is null))
);
create unique index commerce_entitlement_source on cribwise_commerce.entitlement_grants(
  coalesce(account_id,'00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(organization_id,'00000000-0000-0000-0000-000000000000'::uuid),
  capability,source,source_reference);
create index commerce_entitlement_account on cribwise_commerce.entitlement_grants(account_id,capability)
  where revoked_at is null;
create index commerce_entitlement_org on cribwise_commerce.entitlement_grants(organization_id,capability)
  where revoked_at is null;

create table cribwise_commerce.usage_reservations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references cribwise_commerce.organizations(id) on delete cascade,
  capability text not null check(capability ~ '^[a-z][a-z0-9_.:-]{1,99}$'),
  request_key uuid not null,
  requested_units bigint not null check(requested_units between 1 and 9007199254740991),
  period_start timestamptz not null,
  period_end timestamptz not null check(period_end>period_start),
  status text not null default 'reserved' check(status in ('reserved','consumed','released')),
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  unique nulls not distinct(account_id,organization_id,capability,request_key),
  check((status='reserved')=(completed_at is null))
);
create index commerce_usage_period on cribwise_commerce.usage_reservations(
  account_id,organization_id,capability,period_start,status);

create table cribwise_commerce.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'stripe' check(provider='stripe'),
  external_event_id text not null unique check(external_event_id ~ '^evt_[A-Za-z0-9]+$'),
  event_type text not null,
  provider_object_id text not null,
  provider_created_at timestamptz not null,
  result text not null check(result in ('processed','ignored','stale')),
  received_at timestamptz not null default clock_timestamp(),
  processed_at timestamptz not null default clock_timestamp()
);
create index commerce_webhook_history on cribwise_commerce.webhook_events(provider_object_id,provider_created_at desc);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'products','prices','product_capabilities','usage_policies','organizations',
    'organization_members','purchases','subscriptions','entitlement_grants',
    'usage_reservations','webhook_events'
  ] loop
    execute format('alter table cribwise_commerce.%I enable row level security',table_name);
    execute format('revoke all on cribwise_commerce.%I from public,anon,authenticated,service_role',table_name);
  end loop;
end $$;

create function cribwise_commerce.can_manage_organization(p_account uuid,p_organization uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select from cribwise_commerce.organization_members m
    join cribwise_commerce.organizations o on o.id=m.organization_id and o.disabled_at is null
    where m.account_id=p_account and m.organization_id=p_organization
      and m.status='active' and m.role in ('owner','billing_admin'))
$$;
revoke all on function cribwise_commerce.can_manage_organization(uuid,uuid)
  from public,anon,authenticated,service_role;

create function cribwise_commerce.has_capability_for(
  p_account uuid,p_organization uuid,p_capability text
) returns boolean language sql stable security definer set search_path='' as $$
  select p_account is not null and p_capability is not null and
    (p_organization is null or exists(
      select from cribwise_commerce.organization_members m
      join cribwise_commerce.organizations o on o.id=m.organization_id and o.disabled_at is null
      where m.account_id=p_account and m.organization_id=p_organization and m.status='active'))
    and (
      exists(
        select from cribwise_commerce.entitlement_grants g
        where g.capability=p_capability and g.revoked_at is null
          and g.starts_at<=clock_timestamp()
          and (g.expires_at is null or g.expires_at>clock_timestamp())
          and (g.account_id=p_account or (p_organization is not null and g.organization_id=p_organization)))
      or exists(
        select from cribwise_commerce.purchases u
        join cribwise_commerce.prices pr on pr.id=u.price_id
        join cribwise_commerce.product_capabilities pc on pc.product_id=pr.product_id
        where pc.capability=p_capability and pr.billing_interval='one_time'
          and u.status in ('paid','partially_refunded')
          and (u.account_id=p_account or (p_organization is not null and u.organization_id=p_organization)))
      or exists(
        select from cribwise_commerce.subscriptions s
        join cribwise_commerce.purchases u on u.id=s.purchase_id
        join cribwise_commerce.product_capabilities pc on pc.product_id=(
          select pr.product_id from cribwise_commerce.prices pr where pr.id=s.price_id)
        where pc.capability=p_capability and s.status in ('active','trialing')
          and u.status in ('paid','partially_refunded')
          and (s.current_period_end is null or s.current_period_end>clock_timestamp())
          and (s.account_id=p_account or (p_organization is not null and s.organization_id=p_organization)))
    )
$$;
revoke all on function cribwise_commerce.has_capability_for(uuid,uuid,text)
  from public,anon,authenticated,service_role;

create function public.check_cribwise_capability(p_capability text,p_organization_id uuid default null)
returns boolean language sql stable security definer set search_path='' as $$
  select cribwise_commerce.has_capability_for(auth.uid(),p_organization_id,p_capability)
$$;
revoke all on function public.check_cribwise_capability(text,uuid) from public,anon;
grant execute on function public.check_cribwise_capability(text,uuid) to authenticated;

create function public.list_cribwise_commercial_entitlements(p_organization_id uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'capability',caps.capability,'source',caps.source,'expiresAt',caps.expires_at,
    'organizationId',caps.organization_id) order by caps.capability,caps.source),'[]'::jsonb)
  from (
    select g.capability,g.source,g.expires_at,g.organization_id
    from cribwise_commerce.entitlement_grants g
    where g.revoked_at is null and g.starts_at<=clock_timestamp()
      and (g.expires_at is null or g.expires_at>clock_timestamp())
      and (g.account_id=auth.uid() or (p_organization_id is not null and g.organization_id=p_organization_id))
      and (p_organization_id is null or exists(
        select from cribwise_commerce.organization_members m
        where m.organization_id=p_organization_id and m.account_id=auth.uid() and m.status='active'))
    union
    select pc.capability,'purchase',null::timestamptz,u.organization_id
    from cribwise_commerce.purchases u
    join cribwise_commerce.prices pr on pr.id=u.price_id and pr.billing_interval='one_time'
    join cribwise_commerce.product_capabilities pc on pc.product_id=pr.product_id
    where u.status in ('paid','partially_refunded')
      and (u.account_id=auth.uid() or (p_organization_id is not null and u.organization_id=p_organization_id))
      and (p_organization_id is null or exists(
        select from cribwise_commerce.organization_members m
        where m.organization_id=p_organization_id and m.account_id=auth.uid() and m.status='active'))
    union
    select pc.capability,'subscription',s.current_period_end,s.organization_id
    from cribwise_commerce.subscriptions s
    join cribwise_commerce.purchases u on u.id=s.purchase_id
    join cribwise_commerce.prices pr on pr.id=s.price_id
    join cribwise_commerce.product_capabilities pc on pc.product_id=pr.product_id
    where s.status in ('active','trialing') and u.status in ('paid','partially_refunded')
      and (s.current_period_end is null or s.current_period_end>clock_timestamp())
      and (s.account_id=auth.uid() or (p_organization_id is not null and s.organization_id=p_organization_id))
      and (p_organization_id is null or exists(
        select from cribwise_commerce.organization_members m
        where m.organization_id=p_organization_id and m.account_id=auth.uid() and m.status='active'))
  ) caps
$$;
revoke all on function public.list_cribwise_commercial_entitlements(uuid) from public,anon;
grant execute on function public.list_cribwise_commercial_entitlements(uuid) to authenticated;

create function public.list_cribwise_commercial_catalog()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'contractVersion',p.contract_version,'id',p.id,'key',p.product_key,'name',p.name,
    'description',p.description,'prices',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',pr.id,'amountMinor',pr.amount_minor,'currency',pr.currency,
        'billingInterval',pr.billing_interval,'intervalCount',pr.interval_count,
        'termsVersion',pr.terms_version,'terms',pr.terms_text)
        order by pr.amount_minor,pr.billing_interval,pr.id),'[]'::jsonb)
      from cribwise_commerce.prices pr
      where pr.product_id=p.id and pr.active))
    order by p.name,p.id),'[]'::jsonb)
  from cribwise_commerce.products p
  where p.active and exists(select from cribwise_commerce.prices pr
    where pr.product_id=p.id and pr.active)
$$;
revoke all on function public.list_cribwise_commercial_catalog() from public,authenticated;
grant execute on function public.list_cribwise_commercial_catalog() to anon,authenticated;

create function public.create_cribwise_commerce_purchase(
  p_price_id uuid,p_request_key uuid,p_terms_version text,p_terms_accepted boolean,
  p_organization_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid:=(select auth.uid());
  selected cribwise_commerce.prices;
  product_active boolean;
  result cribwise_commerce.purchases;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_price_id is null or p_request_key is null or p_terms_accepted is distinct from true
    or p_terms_version is null or length(btrim(p_terms_version)) not between 1 and 80
    then raise exception 'Purchase confirmation required'; end if;
  if p_organization_id is not null
    and not cribwise_commerce.can_manage_organization(who,p_organization_id)
    then raise exception 'Organization purchase unavailable'; end if;
  select pr.* into selected
    from cribwise_commerce.prices pr
    join cribwise_commerce.products p on p.id=pr.product_id
    where pr.id=p_price_id and pr.active and p.active for share of pr,p;
  product_active:=found;
  if selected.id is null or not product_active or selected.terms_version<>p_terms_version
    then raise exception 'Price unavailable or terms changed'; end if;
  insert into cribwise_commerce.purchases(
    account_id,organization_id,price_id,request_key,amount_minor,currency,billing_interval,
    interval_count,terms_version,terms_accepted_at)
  values(who,p_organization_id,selected.id,p_request_key,selected.amount_minor,selected.currency,
    selected.billing_interval,selected.interval_count,selected.terms_version,clock_timestamp())
  on conflict(account_id,request_key) do nothing;
  select * into result from cribwise_commerce.purchases p
    where p.account_id=who and p.request_key=p_request_key for update;
  if result.price_id<>selected.id or result.organization_id is distinct from p_organization_id
    or result.terms_version<>p_terms_version then raise exception 'Checkout idempotency conflict'; end if;
  return jsonb_build_object('purchaseId',result.id,'priceId',selected.id,
    'providerPriceId',selected.provider_price_id,'billingInterval',selected.billing_interval,
    'amountMinor',result.amount_minor,'currency',result.currency,'status',result.status);
end $$;
revoke all on function public.create_cribwise_commerce_purchase(uuid,uuid,text,boolean,uuid)
  from public,anon;
grant execute on function public.create_cribwise_commerce_purchase(uuid,uuid,text,boolean,uuid)
  to authenticated;

create function public.attach_cribwise_checkout_session(p_purchase_id uuid,p_session_id text)
returns void language plpgsql security definer set search_path='' as $$
declare target cribwise_commerce.purchases;
begin
  if auth.uid() is null or p_session_id is null or p_session_id !~ '^cs_test_[A-Za-z0-9]+$'
    then raise exception 'Invalid checkout session'; end if;
  select * into target from cribwise_commerce.purchases
    where id=p_purchase_id and account_id=auth.uid() for update;
  if not found or target.provider_checkout_session is not null
      and target.provider_checkout_session<>p_session_id
      or target.status not in ('pending','checkout_pending','paid')
    then raise exception 'Purchase unavailable'; end if;
  update cribwise_commerce.purchases set provider_checkout_session=p_session_id,
    status=case when status='pending' then 'checkout_pending' else status end,
    updated_at=clock_timestamp()
    where id=p_purchase_id;
end $$;
revoke all on function public.attach_cribwise_checkout_session(uuid,text) from public,anon;
grant execute on function public.attach_cribwise_checkout_session(uuid,text) to authenticated;

create function public.get_cribwise_purchase_status(p_purchase_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'id',p.id,'status',p.status,'amountMinor',p.amount_minor,'currency',p.currency,
    'billingInterval',p.billing_interval,'intervalCount',p.interval_count,
    'updatedAt',p.updated_at)
  from cribwise_commerce.purchases p
  where p.id=p_purchase_id and p.account_id=auth.uid()
$$;
revoke all on function public.get_cribwise_purchase_status(uuid) from public,anon;
grant execute on function public.get_cribwise_purchase_status(uuid) to authenticated;

create function public.reserve_cribwise_usage(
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
        and (g.account_id=who or (p_organization_id is not null and g.organization_id=p_organization_id))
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
revoke all on function public.reserve_cribwise_usage(text,uuid,bigint,uuid) from public,anon;
grant execute on function public.reserve_cribwise_usage(text,uuid,bigint,uuid) to authenticated;

create function public.finish_cribwise_usage(p_reservation_id uuid,p_succeeded boolean)
returns text language plpgsql security definer set search_path='' as $$
declare result text;
begin
  if auth.uid() is null or p_succeeded is null then raise exception 'Invalid usage completion'; end if;
  update cribwise_commerce.usage_reservations r
    set status=case when p_succeeded then 'consumed' else 'released' end,
      completed_at=clock_timestamp()
    where r.id=p_reservation_id and r.account_id=auth.uid() and r.status='reserved'
    returning r.status into result;
  if result is not null then return result; end if;
  select r.status into result from cribwise_commerce.usage_reservations r
    where r.id=p_reservation_id and r.account_id=auth.uid();
  if result is null then raise exception 'Usage reservation unavailable'; end if;
  if result='consumed' and p_succeeded then return result; end if;
  if result='released' and not p_succeeded then return result; end if;
  raise exception 'Usage reservation already finalized';
end $$;
revoke all on function public.finish_cribwise_usage(uuid,boolean) from public,anon;
grant execute on function public.finish_cribwise_usage(uuid,boolean) to authenticated;

create function public.configure_cribwise_product(
  p_product_key text,p_name text,p_description text,p_active boolean default false
) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if p_product_key is null or p_product_key !~ '^[a-z][a-z0-9_-]{1,63}$'
    or length(btrim(p_name)) not between 1 and 100
    or length(btrim(p_description)) not between 1 and 500 or p_active is null then
    raise exception 'Invalid product configuration'; end if;
  insert into cribwise_commerce.products(product_key,name,description,active)
  values(p_product_key,btrim(p_name),btrim(p_description),p_active)
  on conflict(product_key) do update set name=excluded.name,description=excluded.description,
    active=excluded.active,updated_at=clock_timestamp()
  returning id into result;
  return result;
end $$;

create function public.configure_cribwise_price(
  p_product_id uuid,p_provider_price_id text,p_amount_minor bigint,p_currency text,
  p_billing_interval text,p_interval_count integer,p_terms_version text,p_terms_text text,
  p_active boolean default false
) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if p_product_id is null or p_provider_price_id is null
    or p_provider_price_id !~ '^price_[A-Za-z0-9]+$'
    or p_amount_minor is null or p_amount_minor not between 1 and 9007199254740991
    or p_currency is null or p_currency !~ '^[A-Z]{3}$'
    or p_billing_interval not in ('one_time','month','year')
    or p_interval_count is null or p_interval_count not between 1 and 12
    or (p_billing_interval='one_time' and p_interval_count<>1)
    or length(btrim(p_terms_version)) not between 1 and 80
    or length(btrim(p_terms_text)) not between 1 and 2000 or p_active is null then
    raise exception 'Invalid price configuration'; end if;
  insert into cribwise_commerce.prices(product_id,provider_price_id,amount_minor,currency,
    billing_interval,interval_count,terms_version,terms_text,active)
  values(p_product_id,p_provider_price_id,p_amount_minor,p_currency,p_billing_interval,
    p_interval_count,btrim(p_terms_version),btrim(p_terms_text),p_active)
  on conflict(provider_price_id) do update set active=excluded.active,updated_at=clock_timestamp()
  where cribwise_commerce.prices.product_id=excluded.product_id
    and cribwise_commerce.prices.amount_minor=excluded.amount_minor
    and cribwise_commerce.prices.currency=excluded.currency
    and cribwise_commerce.prices.billing_interval=excluded.billing_interval
    and cribwise_commerce.prices.interval_count=excluded.interval_count
    and cribwise_commerce.prices.terms_version=excluded.terms_version
    and cribwise_commerce.prices.terms_text=excluded.terms_text
  returning id into result;
  if result is null then raise exception 'Stripe price configuration is immutable'; end if;
  return result;
end $$;

create function public.configure_cribwise_product_capability(
  p_product_id uuid,p_capability text,p_included_units bigint default null,p_usage_period text default null
) returns void language plpgsql security definer set search_path='' as $$
begin
  if p_product_id is null or p_capability is null
    or p_capability !~ '^[a-z][a-z0-9_.:-]{1,99}$'
    or (p_included_units is not null and p_included_units not between 0 and 9007199254740991)
    or (p_included_units is null)<>(p_usage_period is null)
    or (p_usage_period is not null and p_usage_period not in ('day','month','year'))
    or not exists(select from cribwise_commerce.products p where p.id=p_product_id) then
    raise exception 'Invalid product capability'; end if;
  if p_included_units is not null and exists(
    select from cribwise_commerce.usage_policies u
    where u.capability=p_capability and u.usage_period<>p_usage_period) then
    raise exception 'Usage period conflicts with capability policy'; end if;
  if exists(select from cribwise_commerce.prices pr
    join cribwise_commerce.purchases p on p.price_id=pr.id
    where pr.product_id=p_product_id) then
    raise exception 'Sold product capabilities are immutable'; end if;
  insert into cribwise_commerce.product_capabilities(product_id,capability,included_units,usage_period)
  values(p_product_id,p_capability,p_included_units,p_usage_period)
  on conflict(product_id,capability) do update set
    included_units=excluded.included_units,usage_period=excluded.usage_period;
end $$;

create function public.configure_cribwise_usage_policy(
  p_capability text,p_free_units bigint,p_usage_period text,p_max_reservation_units bigint default 100000
) returns void language plpgsql security definer set search_path='' as $$
begin
  if p_capability is null or p_capability !~ '^[a-z][a-z0-9_.:-]{1,99}$'
    or p_free_units is null or p_free_units not between 0 and 9007199254740991
    or p_usage_period not in ('day','month','year')
    or p_max_reservation_units is null or p_max_reservation_units not between 1 and 9007199254740991
    or exists(select from cribwise_commerce.product_capabilities pc
      where pc.capability=p_capability and pc.usage_period is not null
        and pc.usage_period<>p_usage_period)
    or exists(select from cribwise_commerce.entitlement_grants g
      where g.capability=p_capability and g.usage_period is not null
        and g.usage_period<>p_usage_period) then
    raise exception 'Invalid usage policy'; end if;
  insert into cribwise_commerce.usage_policies(capability,free_units,usage_period,max_reservation_units)
  values(p_capability,p_free_units,p_usage_period,p_max_reservation_units)
  on conflict(capability) do update set free_units=excluded.free_units,
    usage_period=excluded.usage_period,max_reservation_units=excluded.max_reservation_units,
    updated_at=clock_timestamp();
end $$;

create function public.configure_cribwise_organization(
  p_name text,p_account_id uuid
) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if length(btrim(p_name)) not between 1 and 160 or p_account_id is null then
    raise exception 'Invalid organization'; end if;
  insert into cribwise_commerce.organizations(name) values(btrim(p_name)) returning id into result;
  insert into cribwise_commerce.organization_members(organization_id,account_id,role)
    values(result,p_account_id,'owner');
  return result;
end $$;

create function public.set_cribwise_organization_member(
  p_organization_id uuid,p_account_id uuid,p_role text,p_status text
) returns void language plpgsql security definer set search_path='' as $$
begin
  if p_organization_id is null or p_account_id is null
    or p_role not in ('owner','billing_admin','member')
    or p_status not in ('active','revoked')
    or not exists(select from cribwise_commerce.organizations o where o.id=p_organization_id)
    then raise exception 'Invalid organization membership'; end if;
  insert into cribwise_commerce.organization_members(organization_id,account_id,role,status)
  values(p_organization_id,p_account_id,p_role,p_status)
  on conflict(organization_id,account_id) do update set role=excluded.role,
    status=excluded.status,updated_at=clock_timestamp();
end $$;

create function public.grant_cribwise_promotion(
  p_account_id uuid,p_organization_id uuid,p_capability text,p_source_reference text,
  p_reason text,p_starts_at timestamptz default clock_timestamp(),p_expires_at timestamptz default null,
  p_included_units bigint default null,p_usage_period text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if (p_account_id is null)=(p_organization_id is null)
    or p_capability is null or p_capability !~ '^[a-z][a-z0-9_.:-]{1,99}$'
    or length(btrim(p_source_reference)) not between 1 and 160
    or length(btrim(p_reason)) not between 1 and 300
    or p_starts_at is null or (p_expires_at is not null and p_expires_at<=p_starts_at)
    or (p_included_units is not null and p_included_units not between 0 and 9007199254740991)
    or (p_included_units is null)<>(p_usage_period is null)
    or (p_usage_period is not null and p_usage_period not in ('day','month','year'))
    or exists(select from cribwise_commerce.usage_policies u
      where u.capability=p_capability and p_usage_period is not null
        and u.usage_period<>p_usage_period) then
    raise exception 'Invalid promotional entitlement'; end if;
  insert into cribwise_commerce.entitlement_grants(
    account_id,organization_id,capability,source,source_reference,reason,starts_at,expires_at,
    included_units,usage_period,granted_by)
  values(p_account_id,p_organization_id,p_capability,'promotion',btrim(p_source_reference),
    btrim(p_reason),p_starts_at,p_expires_at,p_included_units,p_usage_period,auth.uid())
  on conflict do nothing returning id into result;
  if result is null then
    select g.id into result from cribwise_commerce.entitlement_grants g
      where g.account_id is not distinct from p_account_id
        and g.organization_id is not distinct from p_organization_id
        and g.capability=p_capability and g.source='promotion'
        and g.source_reference=btrim(p_source_reference);
    if not exists(select from cribwise_commerce.entitlement_grants g
      where g.id=result and g.reason=btrim(p_reason) and g.starts_at=p_starts_at
        and g.expires_at is not distinct from p_expires_at
        and g.included_units is not distinct from p_included_units
        and g.usage_period is not distinct from p_usage_period) then
      raise exception 'Promotional entitlement idempotency conflict'; end if;
  end if;
  return result;
end $$;

create function public.revoke_cribwise_entitlement(p_grant_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_grant_id is null then raise exception 'Invalid entitlement'; end if;
  update cribwise_commerce.entitlement_grants
    set revoked_at=coalesce(revoked_at,clock_timestamp())
    where id=p_grant_id and revoked_at is null;
  return found;
end $$;

create function public.apply_cribwise_payment_webhook(
  p_event_id text,p_event_type text,p_object_id text,p_created_at timestamptz,p_payload jsonb
) returns text language plpgsql security definer set search_path='' as $$
declare
  purchase cribwise_commerce.purchases;
  subscription cribwise_commerce.subscriptions;
  event_inserted integer;
  subscription_upserted integer;
  purchase_id uuid;
  sub_id text;
  outcome text:='ignored';
  refund_amount bigint;
begin
  if p_event_id is null or p_event_id !~ '^evt_[A-Za-z0-9]+$'
    or p_event_type is null
    or p_object_id is null or length(p_object_id) not between 4 and 180
    or p_created_at is null or p_created_at>clock_timestamp()+interval '5 minutes'
    or p_payload is null or jsonb_typeof(p_payload)<>'object'
    or p_event_type not in (
      'checkout.session.completed','checkout.session.async_payment_succeeded',
      'checkout.session.async_payment_failed','checkout.session.expired',
      'customer.subscription.created','customer.subscription.updated',
      'customer.subscription.deleted','charge.refunded')
    then raise exception 'Invalid payment event'; end if;
  insert into cribwise_commerce.webhook_events(
    external_event_id,event_type,provider_object_id,provider_created_at,result)
  values(p_event_id,p_event_type,p_object_id,p_created_at,'ignored')
  on conflict(external_event_id) do nothing;
  get diagnostics event_inserted=row_count;
  if event_inserted=0 then return 'duplicate'; end if;

  if p_event_type like 'checkout.session.%' then
    if coalesce(p_payload->>'purchaseId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then update cribwise_commerce.webhook_events set result='ignored' where external_event_id=p_event_id;
        return 'ignored'; end if;
    purchase_id:=(p_payload->>'purchaseId')::uuid;
    select * into purchase from cribwise_commerce.purchases p where p.id=purchase_id for update;
    if not found or (p_payload->>'priceId') is distinct from purchase.price_id::text
      or (p_payload->>'accountId') is distinct from purchase.account_id::text
      or (purchase.provider_checkout_session is not null
        and purchase.provider_checkout_session is distinct from p_object_id)
      or (p_payload->>'sessionId') is distinct from p_object_id then
      update cribwise_commerce.webhook_events set result='ignored' where external_event_id=p_event_id;
      return 'ignored';
    end if;
    if p_created_at<purchase.last_provider_event_created_at then
      outcome:='stale';
    else
      update cribwise_commerce.purchases set
        provider_checkout_session=coalesce(provider_checkout_session,p_object_id),
        provider_payment_intent=coalesce(provider_payment_intent,nullif(p_payload->>'paymentIntent','')),
        status=case
          when p_event_type in ('checkout.session.completed','checkout.session.async_payment_succeeded')
            and p_payload->>'paymentStatus' in ('paid','no_payment_required') then 'paid'
          when p_event_type='checkout.session.async_payment_failed' and status in ('pending','checkout_pending')
            then 'failed'
          when p_event_type='checkout.session.expired' and status in ('pending','checkout_pending')
            then 'cancelled'
          else status end,
        last_provider_event_created_at=p_created_at,updated_at=clock_timestamp()
        where id=purchase.id;
      outcome:='processed';
    end if;
  elsif p_event_type like 'customer.subscription.%' then
    if coalesce(p_payload->>'purchaseId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(p_payload->>'subscriptionId','') !~ '^sub_[A-Za-z0-9]+$'
      or p_payload->>'status' not in (
        'incomplete','incomplete_expired','trialing','active','past_due','canceled','unpaid','paused')
      then update cribwise_commerce.webhook_events set result='ignored' where external_event_id=p_event_id;
        return 'ignored'; end if;
    purchase_id:=(p_payload->>'purchaseId')::uuid;
    sub_id:=p_payload->>'subscriptionId';
    select p.* into purchase from cribwise_commerce.purchases p
      join cribwise_commerce.prices pr on pr.id=p.price_id and pr.billing_interval<>'one_time'
      where p.id=purchase_id for update of p;
    if not found or (purchase.provider_checkout_session is not null
      and coalesce(p_payload->>'sessionId',purchase.provider_checkout_session)
        is distinct from purchase.provider_checkout_session) then
      update cribwise_commerce.webhook_events set result='ignored' where external_event_id=p_event_id;
      return 'ignored';
    end if;
    select * into subscription from cribwise_commerce.subscriptions s
      where s.provider_subscription_id=sub_id for update;
    if found and p_created_at<subscription.last_provider_event_created_at then
      outcome:='stale';
    else
      insert into cribwise_commerce.subscriptions(
        purchase_id,account_id,organization_id,price_id,provider_subscription_id,
        provider_customer_id,status,current_period_start,current_period_end,
        cancel_at_period_end,last_provider_event_created_at)
      values(purchase.id,purchase.account_id,purchase.organization_id,purchase.price_id,sub_id,
        nullif(p_payload->>'customerId',''),p_payload->>'status',
        case when p_payload->>'currentPeriodStart' ~ '^[0-9]{4}-' then (p_payload->>'currentPeriodStart')::timestamptz end,
        case when p_payload->>'currentPeriodEnd' ~ '^[0-9]{4}-' then (p_payload->>'currentPeriodEnd')::timestamptz end,
        coalesce((p_payload->>'cancelAtPeriodEnd')::boolean,false),p_created_at)
      on conflict(provider_subscription_id) do update set
        provider_customer_id=coalesce(excluded.provider_customer_id,cribwise_commerce.subscriptions.provider_customer_id),
        status=excluded.status,current_period_start=excluded.current_period_start,
        current_period_end=excluded.current_period_end,
        cancel_at_period_end=excluded.cancel_at_period_end,
        last_provider_event_created_at=excluded.last_provider_event_created_at,
        updated_at=clock_timestamp()
      where excluded.purchase_id=cribwise_commerce.subscriptions.purchase_id
        and excluded.last_provider_event_created_at>=cribwise_commerce.subscriptions.last_provider_event_created_at;
      get diagnostics subscription_upserted=row_count;
      outcome:=case when subscription_upserted=0 then 'ignored' else 'processed' end;
    end if;
  elsif p_event_type='charge.refunded' then
    if coalesce(p_payload->>'paymentIntent','') !~ '^pi_[A-Za-z0-9]+$'
      or coalesce(p_payload->>'amountRefunded','') !~ '^[0-9]+$'
      or coalesce(p_payload->>'chargeAmount','') !~ '^[0-9]+$'
      then update cribwise_commerce.webhook_events set result='ignored' where external_event_id=p_event_id;
        return 'ignored'; end if;
    refund_amount:=(p_payload->>'amountRefunded')::bigint;
    select p.* into purchase from cribwise_commerce.purchases p
      where p.provider_payment_intent=p_payload->>'paymentIntent' for update;
    if not found or refund_amount>purchase.amount_minor
      or (p_payload->>'chargeAmount')::bigint<>purchase.amount_minor then
      update cribwise_commerce.webhook_events set result='ignored' where external_event_id=p_event_id;
      return 'ignored';
    end if;
    if p_created_at<purchase.last_provider_event_created_at then
      outcome:='stale';
    elsif purchase.billing_interval<>'one_time' then
      outcome:='ignored';
    else
      update cribwise_commerce.purchases set refunded_minor=refund_amount,
        status=case when refund_amount>=amount_minor then 'refunded' else 'partially_refunded' end,
        last_provider_event_created_at=p_created_at,updated_at=clock_timestamp()
        where id=purchase.id;
      outcome:='processed';
    end if;
  end if;
  update cribwise_commerce.webhook_events set result=outcome where external_event_id=p_event_id;
  return outcome;
end $$;

revoke all on function public.configure_cribwise_product(text,text,text,boolean),
  public.configure_cribwise_price(uuid,text,bigint,text,text,integer,text,text,boolean),
  public.configure_cribwise_product_capability(uuid,text,bigint,text),
  public.configure_cribwise_usage_policy(text,bigint,text,bigint),
  public.configure_cribwise_organization(text,uuid),
  public.set_cribwise_organization_member(uuid,uuid,text,text),
  public.grant_cribwise_promotion(uuid,uuid,text,text,text,timestamptz,timestamptz,bigint,text),
  public.revoke_cribwise_entitlement(uuid),
  public.apply_cribwise_payment_webhook(text,text,text,timestamptz,jsonb)
  from public,anon,authenticated;
grant execute on function public.configure_cribwise_product(text,text,text,boolean),
  public.configure_cribwise_price(uuid,text,bigint,text,text,integer,text,text,boolean),
  public.configure_cribwise_product_capability(uuid,text,bigint,text),
  public.configure_cribwise_usage_policy(text,bigint,text,bigint),
  public.configure_cribwise_organization(text,uuid),
  public.set_cribwise_organization_member(uuid,uuid,text,text),
  public.grant_cribwise_promotion(uuid,uuid,text,text,text,timestamptz,timestamptz,bigint,text),
  public.revoke_cribwise_entitlement(uuid),
  public.apply_cribwise_payment_webhook(text,text,text,timestamptz,jsonb)
  to service_role;
grant usage on schema cribwise_commerce to service_role;

commit;
