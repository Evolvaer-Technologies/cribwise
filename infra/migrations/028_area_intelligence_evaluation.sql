begin;

do $$
begin
  if to_regclass('kw_location.location_records') is null
    or to_regclass('kw_transport.destinations') is null
  then
    raise exception 'KW-1103/KW-1105 prerequisites missing: apply migrations 026 and 027 before migration 028';
  end if;
end $$;

-- KW-1109: authorised environmental area observations.
create table kw_location.environmental_records (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references kw_location.location_records on delete cascade,
  domain text not null check(domain in ('flood_risk','air_quality','green_space','noise','environmental_observation')),
  status text not null check(status in ('known','unknown','unavailable','not_applicable')),
  value jsonb,
  geographic_precision text not null check(geographic_precision in
    ('unknown','country','region','locality','postcode','street','building','unit')),
  provider text not null check(length(btrim(provider)) between 1 and 120),
  provider_reference text check(provider_reference is null or length(provider_reference)<=500),
  licence text,
  attribution text,
  observed_at timestamptz,
  valid_from timestamptz,
  valid_until timestamptz,
  confidence integer not null default 0 check(confidence between 0 and 100),
  limitation text not null check(length(btrim(limitation)) between 1 and 600),
  withdrawn_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check(value is null or jsonb_typeof(value) in ('object','string','number','boolean','array')),
  check(valid_from is null or valid_until is null or valid_from<valid_until)
);
create index environmental_area_lookup
  on kw_location.environmental_records(location_id,domain,observed_at desc)
  where withdrawn_at is null;
revoke all on kw_location.environmental_records from public,anon,authenticated;
alter table kw_location.environmental_records enable row level security;

-- KW-1110: proximity data for education/healthcare, never admission or eligibility.
create table kw_location.facility_records (
  id uuid primary key default gen_random_uuid(),
  location_id uuid references kw_location.location_records on delete set null,
  category text not null check(category in (
    'school','university','gp','pharmacy','hospital','healthcare','education','other')),
  name text not null check(length(btrim(name)) between 1 and 200),
  latitude numeric check(latitude between -90 and 90),
  longitude numeric check(longitude between -180 and 180),
  provider text not null check(length(btrim(provider)) between 1 and 120),
  provider_reference text check(provider_reference is null or length(provider_reference)<=500),
  eligibility_statement text,
  availability_status text not null default 'unknown'
    check(availability_status in ('known','unknown','unavailable','not_applicable')),
  source_observed_at timestamptz,
  valid_until timestamptz,
  confidence integer not null default 0 check(confidence between 0 and 100),
  limitation text not null check(length(btrim(limitation)) between 1 and 600),
  withdrawn_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check((latitude is null)= (longitude is null))
);
create index facility_location_lookup
  on kw_location.facility_records(location_id,category)
  where withdrawn_at is null;
revoke all on kw_location.facility_records from public,anon,authenticated;
alter table kw_location.facility_records enable row level security;

-- KW-1111: eligible area observations and aggregates.
create table kw_location.area_observations (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references kw_location.location_records on delete cascade,
  candidate_id uuid references kw_community.extraction_candidates on delete set null,
  domain text not null check(domain in (
    'transport','living_cost','community','neighbourhood','connectivity','environment','other')),
  status text not null default 'candidate'
    check(status in ('candidate','review','eligible','published','withdrawn')),
  value jsonb,
  observed_at timestamptz,
  sample_size integer not null default 0 check(sample_size between 0 and 1000000),
  supporting_evidence jsonb not null default '[]',
  limitation text not null check(length(btrim(limitation)) between 1 and 600),
  published_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(supporting_evidence)='array')
);
create index area_observation_lookup
  on kw_location.area_observations(location_id,domain,status,observed_at desc);
revoke all on kw_location.area_observations from public,anon,authenticated;
alter table kw_location.area_observations enable row level security;

-- KW-1112: explicitly selected private preferences, never protected characteristics.
create table kw_location.suitability_preferences (
  account uuid primary key references auth.users on delete cascade,
  preferences jsonb not null default '{}',
  accessibility_needs jsonb not null default '[]',
  budget_status jsonb not null default '{}',
  destinations jsonb not null default '[]',
  transport_preferences jsonb not null default '{}',
  excluded_signals jsonb not null default '["protected_characteristic","demographic_proxy","income_profile","housing_status"]',
  policy_version text not null default 'kw1112.1',
  updated_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(preferences)='object'),
  check(jsonb_typeof(accessibility_needs)='array'),
  check(jsonb_typeof(budget_status)='object'),
  check(jsonb_typeof(destinations)='array'),
  check(jsonb_typeof(transport_preferences)='object'),
  check(jsonb_typeof(excluded_signals)='array')
);
revoke all on kw_location.suitability_preferences from public,anon,authenticated;
alter table kw_location.suitability_preferences enable row level security;

-- KW-1113: explicit area comparisons.
create table kw_location.area_comparisons (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  title text not null check(length(btrim(title)) between 1 and 160),
  location_ids jsonb not null,
  preferences jsonb not null default '{}',
  tradeoffs jsonb not null default '[]',
  missing_information jsonb not null default '[]',
  conflicts jsonb not null default '[]',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(location_ids)='array'),
  check(jsonb_typeof(preferences)='object'),
  check(jsonb_typeof(tradeoffs)='array'),
  check(jsonb_typeof(missing_information)='array'),
  check(jsonb_typeof(conflicts)='array')
);
create index area_comparison_account
  on kw_location.area_comparisons(account,updated_at desc);
revoke all on kw_location.area_comparisons from public,anon,authenticated;
alter table kw_location.area_comparisons enable row level security;

-- KW-1114: separate synthetic and human-reviewed location evaluation.
create table kw_location.location_evaluation_runs (
  id uuid primary key default gen_random_uuid(),
  dataset_kind text not null check(dataset_kind in ('synthetic','human_annotated','mixed')),
  metric text not null check(metric in (
    'location_matching','journey_calculation','provider_coverage',
    'data_freshness','geographic_precision','user_usefulness')),
  value numeric not null check(value between 0 and 1),
  sample_size integer not null check(sample_size>0),
  dataset_hash text not null check(length(dataset_hash)=64),
  provider_dependencies jsonb not null default '[]',
  known_limitations text not null check(length(btrim(known_limitations)) between 1 and 600),
  human_reviewed boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  unique(dataset_kind,metric,dataset_hash),
  check(jsonb_typeof(provider_dependencies)='array')
);
revoke all on kw_location.location_evaluation_runs from public,anon,authenticated;
alter table kw_location.location_evaluation_runs enable row level security;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v27;
alter function public.cribwise_community_read_v27(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v27;
alter function public.cribwise_community_write_v27(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); result jsonb;
begin
  if p_query->>'tab'='AreaEvidence' then
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'locationId',e.location_id,'domain',e.domain,'status',e.status,'value',e.value,
      'precision',e.geographic_precision,'provider',e.provider,
      'providerReference',e.provider_reference,'licence',e.licence,
      'attribution',e.attribution,'observedAt',e.observed_at,
      'validFrom',e.valid_from,'validUntil',e.valid_until,
      'confidence',e.confidence,'limitation',e.limitation)
      order by e.observed_at desc,e.id),'[]')
      from kw_location.environmental_records e
      where e.location_id=(p_query->>'locationId')::uuid
        and e.withdrawn_at is null);
  elsif p_query->>'tab'='AreaFacilities' then
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',f.id,'locationId',f.location_id,'category',f.category,'name',f.name,
      'latitude',f.latitude,'longitude',f.longitude,'provider',f.provider,
      'providerReference',f.provider_reference,'eligibilityStatement',f.eligibility_statement,
      'availabilityStatus',f.availability_status,'sourceObservedAt',f.source_observed_at,
      'confidence',f.confidence,'limitation',f.limitation)
      order by f.category,f.name,f.id),'[]')
      from kw_location.facility_records f
      where f.withdrawn_at is null
        and (p_query->>'category' is null or f.category=p_query->>'category'));
  elsif p_query->>'tab'='SuitabilityPreferences' then
    if who is null then raise exception 'Unavailable'; end if;
    return (select coalesce(to_jsonb(p)-'account','{}')
      from kw_location.suitability_preferences p where p.account=who);
  elsif p_query->>'tab'='AreaComparisons' then
    if who is null then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',a.id,'title',a.title,'locationIds',a.location_ids,
      'preferences',a.preferences,'tradeoffs',a.tradeoffs,
      'missingInformation',a.missing_information,'conflicts',a.conflicts,
      'createdAt',a.created_at,'updatedAt',a.updated_at)
      order by a.updated_at desc,a.id),'[]')
      from kw_location.area_comparisons a where a.account=who);
  elsif p_query->>'tab'='AreaObservations' then
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',o.id,'locationId',o.location_id,'candidateId',o.candidate_id,
      'domain',o.domain,'status',o.status,'value',o.value,
      'observedAt',o.observed_at,'sampleSize',o.sample_size,
      'supportingEvidence',o.supporting_evidence,'limitation',o.limitation)
      order by o.observed_at desc,o.id),'[]')
      from kw_location.area_observations o
      where o.location_id=(p_query->>'locationId')::uuid
        and o.status='published' and o.withdrawn_at is null);
  elsif p_query->>'tab'='AreaEvaluation' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc,e.id),'[]')
      from kw_location.location_evaluation_runs e);
  end if;
  result:=kw_community.cribwise_community_read_v27(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); eid uuid;
begin
  if p_action->>'op'='save_suitability_preferences' then
    if who is null then raise exception 'Unavailable'; end if;
    insert into kw_location.suitability_preferences(
      account,preferences,accessibility_needs,budget_status,destinations,
      transport_preferences,excluded_signals,policy_version)
      values(who,coalesce(p_action->'preferences','{}'),
        coalesce(p_action->'accessibilityNeeds','[]'),
        coalesce(p_action->'budgetStatus','{}'),
        coalesce(p_action->'destinations','[]'),
        coalesce(p_action->'transportPreferences','{}'),
        coalesce(p_action->'excludedSignals','["protected_characteristic","demographic_proxy","income_profile","housing_status"]'),
        coalesce(p_action->>'policyVersion','kw1112.1'))
      on conflict(account) do update set preferences=excluded.preferences,
        accessibility_needs=excluded.accessibility_needs,
        budget_status=excluded.budget_status,destinations=excluded.destinations,
        transport_preferences=excluded.transport_preferences,
        excluded_signals=excluded.excluded_signals,
        policy_version=excluded.policy_version,updated_at=clock_timestamp();
    return who;
  elsif p_action->>'op'='save_area_comparison' then
    if who is null or jsonb_typeof(p_action->'locationIds')<> 'array'
      or jsonb_array_length(p_action->'locationIds') not between 2 and 10
      or length(btrim(p_action->>'title')) not between 1 and 160
      then raise exception 'Unavailable'; end if;
    eid:=coalesce((p_action->>'id')::uuid,gen_random_uuid());
    insert into kw_location.area_comparisons(
      id,account,title,location_ids,preferences,tradeoffs,
      missing_information,conflicts)
      values(eid,who,btrim(p_action->>'title'),p_action->'locationIds',
        coalesce(p_action->'preferences','{}'),
        coalesce(p_action->'tradeoffs','[]'),
        coalesce(p_action->'missingInformation','[]'),
        coalesce(p_action->'conflicts','[]'))
      on conflict(id) do update set title=excluded.title,
        location_ids=excluded.location_ids,preferences=excluded.preferences,
        tradeoffs=excluded.tradeoffs,missing_information=excluded.missing_information,
        conflicts=excluded.conflicts,updated_at=clock_timestamp()
        where kw_location.area_comparisons.account=who;
    return eid;
  elsif p_action->>'op'='record_area_evaluation' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      or p_action->>'datasetKind' not in ('synthetic','human_annotated','mixed')
      or p_action->>'metric' not in ('location_matching','journey_calculation','provider_coverage',
        'data_freshness','geographic_precision','user_usefulness')
      or (p_action->>'value')::numeric not between 0 and 1
      or (p_action->>'sampleSize')::int<1
      or length(p_action->>'datasetHash')<>64
      then raise exception 'Unavailable'; end if;
    eid:=gen_random_uuid();
    insert into kw_location.location_evaluation_runs(
      id,dataset_kind,metric,value,sample_size,dataset_hash,
      provider_dependencies,known_limitations,human_reviewed)
      values(eid,p_action->>'datasetKind',p_action->>'metric',
        (p_action->>'value')::numeric,(p_action->>'sampleSize')::int,
        p_action->>'datasetHash',coalesce(p_action->'providerDependencies','[]'),
        btrim(p_action->>'knownLimitations'),coalesce((p_action->>'humanReviewed')::boolean,false))
      on conflict(dataset_kind,metric,dataset_hash) do update set
        value=excluded.value,sample_size=excluded.sample_size,
        provider_dependencies=excluded.provider_dependencies,
        known_limitations=excluded.known_limitations,
        human_reviewed=excluded.human_reviewed,created_at=clock_timestamp();
    return eid;
  end if;
  eid:=kw_community.cribwise_community_write_v27(p_action);
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
