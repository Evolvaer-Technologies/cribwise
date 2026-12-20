begin;

-- KW-1105: provider-independent public transport adapters.
create schema kw_transport;
revoke all on schema kw_transport from public,anon,authenticated;

create table kw_transport.providers (
  id text primary key check(length(btrim(id)) between 1 and 80),
  name text not null check(length(btrim(name)) between 1 and 120),
  mode text not null check(mode in ('bus','train','tram','metro','ferry','coach','multimodal')),
  licence text,
  attribution text,
  schedule_source text not null default 'scheduled'
    check(schedule_source in ('scheduled','real_time','estimated','unknown')),
  terms_url text check(terms_url is null or terms_url like 'https://%'),
  active boolean not null default true,
  created_at timestamptz not null default clock_timestamp()
);
create table kw_transport.stops (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null references kw_transport.providers(id),
  name text not null check(length(btrim(name)) between 1 and 200),
  latitude numeric not null check(latitude between -90 and 90),
  longitude numeric not null check(longitude between -180 and 180),
  source_reference text check(source_reference is null or length(source_reference)<=500),
  valid_until timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create table kw_transport.schedule_snapshots (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null references kw_transport.providers(id),
  stop_id uuid references kw_transport.stops(id) on delete cascade,
  route_reference text check(route_reference is null or length(route_reference)<=200),
  direction text check(direction is null or length(direction)<=200),
  departure_timetable jsonb not null default '{}',
  service_status text not null default 'scheduled'
    check(service_status in ('scheduled','real_time','estimated','unavailable','unknown')),
  observed_at timestamptz,
  valid_from timestamptz not null default clock_timestamp(),
  valid_until timestamptz,
  source_reference text check(source_reference is null or length(source_reference)<=500),
  created_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(departure_timetable)='object'),
  check(valid_until is null or valid_until>valid_from)
);
create table kw_transport.journey_snapshots (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null references kw_transport.providers(id),
  origin_label text not null check(length(btrim(origin_label)) between 1 and 200),
  destination_label text not null check(length(btrim(destination_label)) between 1 and 200),
  origin_latitude numeric check(origin_latitude between -90 and 90),
  origin_longitude numeric check(origin_longitude between -180 and 180),
  destination_latitude numeric check(destination_latitude between -90 and 90),
  destination_longitude numeric check(destination_longitude between -180 and 180),
  departure_at timestamptz,
  arrival_at timestamptz,
  modes jsonb not null,
  transfers integer check(transfers is null or transfers between 0 and 100),
  walking_minutes integer check(walking_minutes is null or walking_minutes between 0 and 1440),
  status text not null default 'unknown'
    check(status in ('available','unknown','unavailable','impractical')),
  fare_status text not null default 'unknown'
    check(fare_status in ('confirmed','estimated','missing','unknown')),
  fare_minor bigint check(fare_minor is null or fare_minor between 0 and 9007199254740991),
  currency text check(currency is null or currency ~ '^[A-Z]{3}$'),
  source_reference text check(source_reference is null or length(source_reference)<=500),
  created_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(modes)='array'),
  check(arrival_at is null or departure_at is null or arrival_at>=departure_at),
  check((fare_status='confirmed')=(fare_minor is not null))
);
create index transport_stop_location
  on kw_transport.stops(latitude,longitude)
  where withdrawn_at is null;
create index transport_schedule_due
  on kw_transport.schedule_snapshots(valid_from,valid_until);
create index transport_journey_lookup
  on kw_transport.journey_snapshots(departure_at,status);
revoke all on kw_transport.providers,kw_transport.stops,
  kw_transport.schedule_snapshots,kw_transport.journey_snapshots
  from public,anon,authenticated;
alter table kw_transport.providers enable row level security;
alter table kw_transport.stops enable row level security;
alter table kw_transport.schedule_snapshots enable row level security;
alter table kw_transport.journey_snapshots enable row level security;

-- KW-1106: private regular destinations.
create table kw_transport.destinations (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  kind text not null check(kind in ('work','school','university','other')),
  label text not null check(length(btrim(label)) between 1 and 200),
  location_id uuid references kw_location.location_records on delete set null,
  weekdays jsonb not null default '[]',
  weeks_per_year integer not null check(weeks_per_year between 0 and 52),
  start_time time,
  end_time time,
  frequency text not null default 'regular'
    check(frequency in ('regular','occasional','seasonal','unknown')),
  relative_importance integer not null default 50 check(relative_importance between 0 and 100),
  private_by_default boolean not null default true,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  retired_at timestamptz,
  check(jsonb_typeof(weekdays)='array')
);
create index transport_destination_account
  on kw_transport.destinations(account,kind)
  where retired_at is null;
revoke all on kw_transport.destinations from public,anon,authenticated;
alter table kw_transport.destinations enable row level security;

-- KW-1107: private shift and route plans.
create table kw_transport.route_plans (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  destination_id uuid not null references kw_transport.destinations on delete cascade,
  plan_version text not null default 'kw1107.1',
  departure_at timestamptz,
  arrival_at timestamptz,
  weekday integer check(weekday is null or weekday between 1 and 7),
  overnight boolean not null default false,
  outbound_modes jsonb not null default '[]',
  return_modes jsonb not null default '[]',
  transfers integer check(transfers is null or transfers between 0 and 100),
  walking_minutes integer check(walking_minutes is null or walking_minutes between 0 and 1440),
  status text not null default 'unknown'
    check(status in ('available','unknown','unavailable','impractical')),
  unavailable_reason text check(unavailable_reason is null or length(unavailable_reason)<=600),
  timetable_source text not null default 'unknown'
    check(timetable_source in ('scheduled','real_time','user_entered','provider_estimate','unknown')),
  created_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(outbound_modes)='array'),
  check(jsonb_typeof(return_modes)='array')
);
create index transport_route_account
  on kw_transport.route_plans(account,created_at desc);
revoke all on kw_transport.route_plans from public,anon,authenticated;
alter table kw_transport.route_plans enable row level security;

-- KW-1108: transport costs integrate with True Cost as recurring/conditional expense rows.
create table kw_transport.travel_costs (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  route_plan_id uuid references kw_transport.route_plans on delete set null,
  kind text not null check(kind in ('fare','pass','fuel','parking','toll','other')),
  amount_minor bigint check(amount_minor is null or amount_minor between 0 and 9007199254740991),
  currency text check(currency is null or currency ~ '^[A-Z]{3}$'),
  period text check(period is null or period in ('week','month','year','contract')),
  source text not null check(source in ('confirmed','provider_estimate','user_entered','unknown')),
  confirmed_at timestamptz,
  valid_until timestamptz,
  assumptions jsonb not null default '[]',
  created_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(assumptions)='array')
);
create index transport_cost_account
  on kw_transport.travel_costs(account,route_plan_id);
revoke all on kw_transport.travel_costs from public,anon,authenticated;
alter table kw_transport.travel_costs enable row level security;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v26;
alter function public.cribwise_community_read_v26(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v26;
alter function public.cribwise_community_write_v26(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); result jsonb;
begin
  if p_query->>'tab'='Destinations' then
    if who is null then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',d.id,'kind',d.kind,'label',d.label,'locationId',d.location_id,
      'weekdays',d.weekdays,'weeksPerYear',d.weeks_per_year,
      'startTime',d.start_time,'endTime',d.end_time,'frequency',d.frequency,
      'relativeImportance',d.relative_importance) order by d.updated_at desc,d.id),'[]')
      from kw_transport.destinations d
      where d.account=who and d.retired_at is null);
  elsif p_query->>'tab'='TransportRoutes' then
    if who is null then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',r.id,'destinationId',r.destination_id,'departureAt',r.departure_at,
      'arrivalAt',r.arrival_at,'weekday',r.weekday,'overnight',r.overnight,
      'outboundModes',r.outbound_modes,'returnModes',r.return_modes,
      'transfers',r.transfers,'walkingMinutes',r.walking_minutes,
      'status',r.status,'unavailableReason',r.unavailable_reason,
      'timetableSource',r.timetable_source) order by r.created_at desc,r.id),'[]')
      from kw_transport.route_plans r
      where r.account=who);
  elsif p_query->>'tab'='TransportCosts' then
    if who is null then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',c.id,'routePlanId',c.route_plan_id,'kind',c.kind,
      'amountMinor',c.amount_minor,'currency',c.currency,'period',c.period,
      'source',c.source,'confirmedAt',c.confirmed_at,'validUntil',c.valid_until,
      'assumptions',c.assumptions) order by c.created_at desc,c.id),'[]')
      from kw_transport.travel_costs c where c.account=who);
  end if;
  result:=kw_community.cribwise_community_read_v26(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); eid uuid;
begin
  if p_action->>'op'='save_destination' then
    if who is null or length(btrim(p_action->>'label')) not between 1 and 200
      then raise exception 'Unavailable'; end if;
    if p_action->>'kind' not in ('work','school','university','other')
      or jsonb_typeof(p_action->'weekdays')<> 'array'
      or (p_action->>'weeksPerYear')::int not between 0 and 52
      or (p_action->>'relativeImportance')::int not between 0 and 100
      then raise exception 'Invalid destination'; end if;
    eid:=coalesce((p_action->>'id')::uuid,gen_random_uuid());
    insert into kw_transport.destinations(
      id,account,kind,label,location_id,weekdays,weeks_per_year,
      start_time,end_time,frequency,relative_importance)
      values(eid,who,p_action->>'kind',btrim(p_action->>'label'),
        (p_action->>'locationId')::uuid,p_action->'weekdays',
        (p_action->>'weeksPerYear')::int,(p_action->>'startTime')::time,
        (p_action->>'endTime')::time,coalesce(p_action->>'frequency','regular'),
        (p_action->>'relativeImportance')::int)
      on conflict(id) do update set kind=excluded.kind,label=excluded.label,
        location_id=excluded.location_id,weekdays=excluded.weekdays,
        weeks_per_year=excluded.weeks_per_year,start_time=excluded.start_time,
        end_time=excluded.end_time,frequency=excluded.frequency,
        relative_importance=excluded.relative_importance,updated_at=clock_timestamp()
        where kw_transport.destinations.account=who;
    return eid;
  elsif p_action->>'op'='save_route_plan' then
    if who is null then raise exception 'Unavailable'; end if;
    eid:=gen_random_uuid();
    insert into kw_transport.route_plans(
      id,account,destination_id,departure_at,arrival_at,weekday,overnight,
      outbound_modes,return_modes,transfers,walking_minutes,status,
      unavailable_reason,timetable_source)
      select eid,who,d.id,(p_action->>'departureAt')::timestamptz,
        (p_action->>'arrivalAt')::timestamptz,(p_action->>'weekday')::int,
        coalesce((p_action->>'overnight')::boolean,false),
        coalesce(p_action->'outboundModes','[]'),coalesce(p_action->'returnModes','[]'),
        (p_action->>'transfers')::int,(p_action->>'walkingMinutes')::int,
        coalesce(p_action->>'status','unknown'),p_action->>'unavailableReason',
        coalesce(p_action->>'timetableSource','unknown')
      from kw_transport.destinations d where d.id=(p_action->>'destinationId')::uuid and d.account=who;
    if not found then raise exception 'Destination unavailable'; end if;
    return eid;
  elsif p_action->>'op'='save_transport_cost' then
    if who is null then raise exception 'Unavailable'; end if;
    eid:=gen_random_uuid();
    if p_action->>'source' not in ('confirmed','provider_estimate','user_entered','unknown')
      or p_action->>'kind' not in ('fare','pass','fuel','parking','toll','other')
      then raise exception 'Invalid transport cost'; end if;
    insert into kw_transport.travel_costs(
      id,account,route_plan_id,kind,amount_minor,currency,period,
      source,confirmed_at,valid_until,assumptions)
      values(eid,who,(p_action->>'routePlanId')::uuid,p_action->>'kind',
        (p_action->>'amountMinor')::bigint,p_action->>'currency',p_action->>'period',
        p_action->>'source',(p_action->>'confirmedAt')::timestamptz,
        (p_action->>'validUntil')::timestamptz,coalesce(p_action->'assumptions','[]'));
    return eid;
  end if;
  eid:=kw_community.cribwise_community_write_v26(p_action);
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
