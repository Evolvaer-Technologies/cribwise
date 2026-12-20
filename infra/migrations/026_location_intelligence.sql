begin;

-- KW-1101: optional PostGIS, otherwise numeric coordinates and GIST/B-tree fallback.
create schema kw_location;
revoke all on schema kw_location from public,anon,authenticated;

create table kw_location.location_records (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('postcode','town','neighbourhood','district','address','area')),
  label text not null check(length(btrim(label)) between 1 and 200),
  canonical_key text not null check(length(canonical_key)<=200),
  latitude numeric check(latitude between -90 and 90),
  longitude numeric check(longitude between -180 and 180),
  geography_precision text not null default 'unknown'
    check(geography_precision in ('unknown','country','region','locality','postcode','street','building','unit')),
  source text not null check(source in ('openstreetmap','postcode_provider','property_registry','listing','user_confirmed','community')),
  source_reference text check(source_reference is null or length(source_reference)<=500),
  confidence integer not null default 0 check(confidence between 0 and 100),
  boundary jsonb,
  valid_from timestamptz not null default clock_timestamp(),
  valid_until timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  retired_at timestamptz,
  unique(kind,canonical_key),
  check((latitude is null)= (longitude is null)),
  check(boundary is null or jsonb_typeof(boundary)='object'),
  check(valid_until is null or valid_until>valid_from)
);
create index location_coordinate_lookup on kw_location.location_records(latitude,longitude)
  where retired_at is null;
create index location_kind_lookup on kw_location.location_records(kind,canonical_key)
  where retired_at is null;
revoke all on schema kw_location from public,anon,authenticated;
alter table kw_location.location_records enable row level security;
revoke all on kw_location.location_records from public,anon,authenticated;

do $$
begin
  if exists(select from pg_available_extensions where name='postgis' and installed_version is not null) then
    execute 'alter table kw_location.location_records add column if not exists geom geometry(Point,4326)';
    execute 'update kw_location.location_records set geom=ST_SetSRID(ST_MakePoint(longitude::double precision,latitude::double precision),4326)
      where latitude is not null and longitude is not null';
    execute 'create index if not exists location_postgis_gix on kw_location.location_records using gist(geom)
      where retired_at is null';
  end if;
end $$;

-- KW-1102: resolution attempts retain evidence and ambiguity.
create table kw_location.location_resolutions (
  id uuid primary key default gen_random_uuid(),
  account uuid references auth.users on delete cascade,
  query text not null check(length(btrim(query)) between 1 and 200),
  kind text not null check(kind in ('postcode','town','neighbourhood','district','address','area','unknown')),
  matched_location uuid references kw_location.location_records on delete set null,
  precision text not null check(precision in ('unknown','country','region','locality','postcode','street','building','unit')),
  source text not null,
  confidence integer not null check(confidence between 0 and 100),
  ambiguous boolean not null default false,
  candidates jsonb not null default '[]',
  created_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(candidates)='array')
);
create index location_resolution_account
  on kw_location.location_resolutions(account,created_at desc);
revoke all on kw_location.location_resolutions from public,anon,authenticated;
alter table kw_location.location_resolutions enable row level security;

-- KW-1103: user-saved areas and community area links.
create table kw_location.saved_areas (
  account uuid not null references auth.users on delete cascade,
  location_id uuid not null references kw_location.location_records on delete cascade,
  label text not null check(length(btrim(label)) between 1 and 200),
  notification_preference text not null default 'off'
    check(notification_preference in ('off','digest','all')),
  created_at timestamptz not null default clock_timestamp(),
  primary key(account,location_id)
);
create index saved_area_account
  on kw_location.saved_areas(account,created_at desc);
revoke all on kw_location.saved_areas from public,anon,authenticated;
alter table kw_location.saved_areas enable row level security;

-- KW-1104: authorised POI records. No opening hours or live availability.
create table kw_location.amenities (
  id uuid primary key default gen_random_uuid(),
  category text not null check(category in (
    'supermarket','pharmacy','healthcare','education','transport_stop',
    'green_space','community','other')),
  name text not null check(length(btrim(name)) between 1 and 200),
  latitude numeric not null check(latitude between -90 and 90),
  longitude numeric not null check(longitude between -180 and 180),
  provider text not null check(length(btrim(provider)) between 1 and 120),
  provider_reference text check(provider_reference is null or length(provider_reference)<=500),
  licence text check(licence is null or length(licence)<=500),
  attribution text check(attribution is null or length(attribution)<=500),
  confidence integer not null default 0 check(confidence between 0 and 100),
  source_observed_at timestamptz,
  valid_until timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check(valid_until is null or valid_until>created_at)
);
create index amenity_category_location
  on kw_location.amenities(category,latitude,longitude)
  where withdrawn_at is null;
revoke all on kw_location.amenities from public,anon,authenticated;
alter table kw_location.amenities enable row level security;

-- Straight-line distance is explicit. Routed distance requires a separate provider result.
create function kw_location.distance_meters(p_lat1 numeric,p_lon1 numeric,p_lat2 numeric,p_lon2 numeric)
returns numeric language sql immutable set search_path='' as $$
  select case
    when p_lat1 is null or p_lon1 is null or p_lat2 is null or p_lon2 is null then null
    when p_lat1 between -90 and 90 and p_lon1 between -180 and 180
      and p_lat2 between -90 and 90 and p_lon2 between -180 and 180
    then 6371000*2*asin(sqrt(
      sin(radians(p_lat2-p_lat1)/2)^2+
      cos(radians(p_lat1))*cos(radians(p_lat2))*sin(radians(p_lon2-p_lon1)/2)^2))
    else null end;
$$;
revoke all on function kw_location.distance_meters(numeric,numeric,numeric,numeric)
  from public,anon,authenticated;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v25;
alter function public.cribwise_community_read_v25(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v25;
alter function public.cribwise_community_write_v25(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); result jsonb;
begin
  if p_query->>'tab'='AreaDiscovery' then
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',l.id,'kind',l.kind,'label',l.label,
      'latitude',l.latitude,'longitude',l.longitude,
      'precision',l.geography_precision,'source',l.source,
      'confidence',l.confidence,'validUntil',l.valid_until)
      order by l.confidence desc,l.label,l.id),'[]')
      from kw_location.location_records l
      where l.retired_at is null
        and (p_query->>'kind' is null or l.kind=p_query->>'kind')
        and (p_query->>'search' is null
          or strpos(lower(l.label),lower(btrim(p_query->>'search')))>0)
      limit 50);
  elsif p_query->>'tab'='SavedAreas' then
    if who is null then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'locationId',s.location_id,'label',s.label,
      'notificationPreference',s.notification_preference)
      order by s.created_at desc),'[]')
      from kw_location.saved_areas s where s.account=who);
  elsif p_query->>'tab'='AreaAmenities' then
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',a.id,'category',a.category,'name',a.name,
      'latitude',a.latitude,'longitude',a.longitude,
      'provider',a.provider,'licence',a.licence,
      'attribution',a.attribution,'confidence',a.confidence,
      'distanceKind','straight_line')
      order by a.category,a.name,a.id),'[]')
      from kw_location.amenities a
      where a.withdrawn_at is null
        and (a.valid_until is null or a.valid_until>clock_timestamp())
        and (p_query->>'category' is null or a.category=p_query->>'category')
      limit 100);
  end if;
  result:=kw_community.cribwise_community_read_v25(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); eid uuid;
begin
  if p_action->>'op'='save_area' then
    if who is null then raise exception 'Unavailable'; end if;
    eid:= (p_action->>'locationId')::uuid;
    insert into kw_location.saved_areas(account,location_id,label,notification_preference)
      select who,l.id,coalesce(p_action->>'label',l.label),
        coalesce(p_action->>'notifications','off')
      from kw_location.location_records l where l.id=eid and l.retired_at is null
      on conflict(account,location_id) do update set
        label=excluded.label,notification_preference=excluded.notification_preference;
    if not found then raise exception 'Area unavailable'; end if;
    return eid;
  elsif p_action->>'op'='remove_saved_area' then
    if who is null then raise exception 'Unavailable'; end if;
    eid:= (p_action->>'locationId')::uuid;
    delete from kw_location.saved_areas where account=who and location_id=eid;
    return eid;
  elsif p_action->>'op'='resolve_location' then
    if who is null then raise exception 'Unavailable'; end if;
    eid:=gen_random_uuid();
    insert into kw_location.location_resolutions(
      id,account,query,kind,matched_location,precision,source,confidence,ambiguous,candidates)
      values(eid,who,btrim(p_action->>'query'),coalesce(p_action->>'kind','unknown'),
        (p_action->>'locationId')::uuid,coalesce(p_action->>'precision','unknown'),
        coalesce(p_action->>'source','community'),coalesce((p_action->>'confidence')::int,0),
        coalesce((p_action->>'ambiguous')::boolean,false),
        coalesce(p_action->'candidates','[]'));
    return eid;
  end if;
  eid:=kw_community.cribwise_community_write_v25(p_action);
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
