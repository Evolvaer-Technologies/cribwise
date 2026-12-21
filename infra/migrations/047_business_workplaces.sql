begin;

create table cribwise_business.workplaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references cribwise_commerce.organizations(id) on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 160),
  address_text text not null check(length(btrim(address_text)) between 1 and 300),
  postcode text check(postcode is null or length(btrim(postcode)) between 2 and 20),
  country_code text not null default 'GB' check(country_code ~ '^[A-Z]{2}$'),
  timezone text not null default 'Europe/London' check(length(timezone) between 1 and 80),
  active boolean not null default true,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index business_workplaces_org on cribwise_business.workplaces(organization_id,active,name);

create table cribwise_business.workplace_shifts (
  id uuid primary key default gen_random_uuid(),
  workplace_id uuid not null references cribwise_business.workplaces(id) on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 120),
  days_of_week jsonb not null check(jsonb_typeof(days_of_week)='array'
    and jsonb_array_length(days_of_week) between 1 and 7),
  start_time time not null,
  end_time time not null,
  timezone text not null check(length(timezone) between 1 and 80),
  active boolean not null default true,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check(start_time<>end_time)
);
create index business_shifts_workplace on cribwise_business.workplace_shifts(workplace_id,active);

alter table cribwise_business.workplaces enable row level security;
alter table cribwise_business.workplace_shifts enable row level security;
revoke all on cribwise_business.workplaces,cribwise_business.workplace_shifts
  from public,anon,authenticated,service_role;

create function public.create_cribwise_business_workplace(
  p_organization_id uuid,p_name text,p_address text,p_postcode text,
  p_country_code text default 'GB',p_timezone text default 'Europe/London'
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  result uuid;
begin
  if not cribwise_business.has_role(p_organization_id,array['owner','manager','coordinator'])
    then raise exception 'Workplace administration unavailable'; end if;
  if length(btrim(p_name)) not between 1 and 160
    or length(btrim(p_address)) not between 1 and 300
    or p_country_code is null or p_country_code !~ '^[A-Z]{2}$'
    or p_timezone is null or length(p_timezone) not between 1 and 80
    then raise exception 'Invalid workplace'; end if;
  insert into cribwise_business.workplaces(
    organization_id,name,address_text,postcode,country_code,timezone)
  values(p_organization_id,btrim(p_name),btrim(p_address),
    nullif(btrim(p_postcode),''),p_country_code,p_timezone)
  returning id into result;
  return result;
end $$;
revoke all on function public.create_cribwise_business_workplace(uuid,text,text,text,text,text)
  from public,anon,authenticated;
grant execute on function public.create_cribwise_business_workplace(uuid,text,text,text,text,text)
  to authenticated;

create function public.set_cribwise_business_workplace_active(p_workplace_id uuid,p_active boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  organization_id uuid;
begin
  if p_active is null then raise exception 'Invalid workplace'; end if;
  select w.organization_id into organization_id
  from cribwise_business.workplaces w where w.id=p_workplace_id;
  if organization_id is null or not cribwise_business.has_role(
    organization_id,array['owner','manager','coordinator'])
    then raise exception 'Workplace administration unavailable'; end if;
  update cribwise_business.workplaces set active=p_active,updated_at=clock_timestamp()
  where id=p_workplace_id;
  return p_workplace_id;
end $$;
revoke all on function public.set_cribwise_business_workplace_active(uuid,boolean)
  from public,anon,authenticated;
grant execute on function public.set_cribwise_business_workplace_active(uuid,boolean)
  to authenticated;

create function public.create_cribwise_business_shift(
  p_workplace_id uuid,p_name text,p_days jsonb,p_start time,p_end time,p_timezone text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  organization_id uuid;
  result uuid;
begin
  select w.organization_id into organization_id
  from cribwise_business.workplaces w where w.id=p_workplace_id;
  if organization_id is null or not cribwise_business.has_role(
    organization_id,array['owner','manager','coordinator'])
    then raise exception 'Shift administration unavailable'; end if;
  if length(btrim(p_name)) not between 1 and 120 or p_days is null
    or jsonb_typeof(p_days)<>'array'
    or jsonb_array_length(p_days) not between 1 and 7
    or exists(select from jsonb_array_elements_text(p_days) d
      where d not in ('1','2','3','4','5','6','7'))
    or p_start is null or p_end is null or p_start=p_end
    or p_timezone is null or length(p_timezone) not between 1 and 80
    then raise exception 'Invalid workplace shift'; end if;
  insert into cribwise_business.workplace_shifts(
    workplace_id,name,days_of_week,start_time,end_time,timezone)
  values(p_workplace_id,btrim(p_name),p_days,p_start,p_end,p_timezone)
  returning id into result;
  return result;
end $$;
revoke all on function public.create_cribwise_business_shift(uuid,text,jsonb,time,time,text)
  from public,anon,authenticated;
grant execute on function public.create_cribwise_business_shift(uuid,text,jsonb,time,time,text)
  to authenticated;

create function public.list_cribwise_business_workplaces(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',w.id,'name',w.name,'addressText',w.address_text,'postcode',w.postcode,
    'countryCode',w.country_code,'timezone',w.timezone,'active',w.active,
    'shifts',coalesce((select jsonb_agg(jsonb_build_object(
      'id',s.id,'name',s.name,'daysOfWeek',s.days_of_week,
      'startTime',s.start_time,'endTime',s.end_time,'timezone',s.timezone,'active',s.active)
      order by s.name,s.id)
      from cribwise_business.workplace_shifts s
      where s.workplace_id=w.id),'[]'::jsonb))
    order by w.name,w.id),'[]'::jsonb)
  from cribwise_business.workplaces w
  where w.organization_id=p_organization_id
    and cribwise_business.has_role(p_organization_id,array['owner','billing_admin','manager','coordinator','participant','member'])
$$;
revoke all on function public.list_cribwise_business_workplaces(uuid)
  from public,anon,authenticated;
grant execute on function public.list_cribwise_business_workplaces(uuid)
  to authenticated;

commit;
