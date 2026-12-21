begin;

alter table cribwise_monitoring.events
  drop constraint events_contract_version_check,
  add constraint events_contract_version_check
    check(contract_version in ('kw1601.1','kw1607.1')),
  drop constraint events_category_check,
  add constraint events_category_check
    check(category in (
      'listing','property','evidence','financial','community','location','preference','comparison','transport')),
  drop constraint events_subject_type_check,
  add constraint events_subject_type_check
    check(subject_type in (
      'listing','property','evidence','financial','community','location','preference','comparison','transport'));

alter table cribwise_monitoring.subscriptions
  add column profile_id uuid references public.cribwise_housing_profiles(id) on delete cascade;

do $$
declare constraint_row record;
begin
  for constraint_row in
    select conname
    from pg_constraint
    where conrelid='cribwise_monitoring.subscriptions'::regclass
      and contype='c' and pg_get_constraintdef(oid) like '%target_type%'
  loop
    execute format('alter table cribwise_monitoring.subscriptions drop constraint %I',
      constraint_row.conname);
  end loop;
end $$;

alter table cribwise_monitoring.subscriptions
  add constraint subscriptions_target_type_check
    check(target_type in ('property','comparison','search','profile')),
  add constraint subscriptions_target_shape_check check(
    (target_type='property' and property_id is not null and comparison_id is null and group_id is null
      and profile_id is null and search_filter is null)
    or (target_type='comparison' and property_id is null and comparison_id is not null
      and profile_id is null and search_filter is null)
    or (target_type='search' and property_id is null and comparison_id is null and group_id is null
      and profile_id is null and search_filter is not null)
    or (target_type='profile' and property_id is null and comparison_id is null and group_id is null
      and profile_id is not null and search_filter is null)),
  add constraint subscriptions_group_target_check
    check(group_id is null or target_type='comparison');
create index proactive_subscriptions_profile on cribwise_monitoring.subscriptions(profile_id)
  where profile_id is not null;

alter table cribwise_monitoring.alerts
  add column match_result jsonb not null default '{}'::jsonb
    check(jsonb_typeof(match_result)='object' and pg_column_size(match_result)<=4096);

create function private.suppress_unmatched_profile_alert()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.match_result='{}'::jsonb and exists(
    select 1 from cribwise_monitoring.subscriptions s
    where s.id=new.subscription_id and s.target_type='profile'
  ) then return null; end if;
  return new;
end $$;
revoke all on function private.suppress_unmatched_profile_alert()
  from public,anon,authenticated,service_role;
create trigger suppress_unmatched_profile_alert before insert on cribwise_monitoring.alerts
  for each row execute function private.suppress_unmatched_profile_alert();

create table cribwise_monitoring.financial_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null references public.cribwise_housing_profiles(id) on delete cascade,
  scenario_id uuid not null,
  property_id uuid references public.cribwise_properties(id) on delete set null,
  calculation_version text not null check(length(btrim(calculation_version)) between 1 and 80),
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  monthly_total_minor bigint not null check(monthly_total_minor between 0 and 9007199254740991),
  cost_inputs jsonb not null check(
    jsonb_typeof(cost_inputs)='object' and pg_column_size(cost_inputs)<=1800),
  observed_at timestamptz not null check(isfinite(observed_at)),
  valid_until timestamptz check(valid_until is null or valid_until>observed_at),
  created_at timestamptz not null default clock_timestamp()
);
create index proactive_financial_snapshot_history
  on cribwise_monitoring.financial_snapshots(owner_id,profile_id,scenario_id,created_at desc);
alter table cribwise_monitoring.financial_snapshots enable row level security;
revoke all on cribwise_monitoring.financial_snapshots from public,anon,authenticated,service_role;

create table cribwise_monitoring.decision_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null references public.cribwise_housing_profiles(id) on delete cascade,
  comparison_id text not null check(length(btrim(comparison_id)) between 1 and 200),
  profile_version integer not null check(profile_version>0),
  evidence_version text not null check(length(btrim(evidence_version)) between 1 and 80),
  calculation_version text not null check(length(btrim(calculation_version)) between 1 and 80),
  results jsonb not null check(
    jsonb_typeof(results)='array' and jsonb_array_length(results) between 1 and 10
      and pg_column_size(results)<=8192),
  created_at timestamptz not null default clock_timestamp()
);
create index proactive_decision_snapshot_history
  on cribwise_monitoring.decision_snapshots(owner_id,profile_id,comparison_id,created_at desc);
alter table cribwise_monitoring.decision_snapshots enable row level security;
revoke all on cribwise_monitoring.decision_snapshots from public,anon,authenticated,service_role;

create function cribwise_monitoring.publish_kw1607_event(p_event jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_event_id uuid;
  key_id uuid;
  existing cribwise_monitoring.events;
begin
  if jsonb_typeof(p_event)<>'object'
    or p_event - array['version','idempotencyKey','category','subjectType','subjectId','ownerId','groupId',
      'propertyId','previousVersion','currentVersion','changedFields','occurredAt','provenance','changes']<>'{}'::jsonb
    or not (p_event ?& array['version','idempotencyKey','category','subjectType','subjectId','ownerId','groupId',
      'propertyId','previousVersion','currentVersion','changedFields','occurredAt','provenance','changes'])
    or p_event->>'version'<>'kw1607.1'
    or p_event->>'category' not in (
      'listing','property','evidence','financial','community','location','preference','comparison','transport')
    or p_event->>'subjectType' not in (
      'listing','property','evidence','financial','community','location','preference','comparison','transport')
    or jsonb_typeof(p_event->'changedFields')<>'array'
    or jsonb_typeof(p_event->'provenance')<>'object'
    or (p_event->'provenance') - array[
      'sourceType','sourceId','sourceRevision','verification','observedAt','validUntil']<>'{}'::jsonb
    or not (p_event->'provenance' ?& array[
      'sourceType','sourceId','sourceRevision','verification','observedAt','validUntil'])
    or p_event->'provenance'->>'sourceType' not in (
      'official','listing','community','user_reported','calculated','provider','unknown')
    or (nullif(p_event->'provenance'->>'sourceId','') is not null
      and p_event->'provenance'->>'sourceId' !~*
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    or p_event->'provenance'->>'verification' not in
      ('unverified','corroborated','independently_verified','confirmed','disputed','withdrawn','unknown')
    or jsonb_typeof(p_event->'changes')<>'object'
    or (p_event->'changes') - array[
      'previousAmountMinor','currentAmountMinor','monthlyDeltaMinor','currency','period',
      'previousAvailability','currentAvailability','validUntil','area','beds','source','published',
      'propertyLevel','claimKey','verification','observedAt','observedUntil','status','attribute','kind',
      'canonicalKey','confidence','previousRevision','currentRevision','profileId','scenarioId',
      'changedInputs','changePercent','calculationVersion','previousCalculationVersion',
      'evidenceVersion','previousEvidenceVersion','topCandidate','previousTopCandidate',
      'suitability','previousSuitability','constraintStatus','previousConstraintStatus',
      'evidenceCoverage','previousEvidenceCoverage','explanation','locationId','journeyMinutes',
      'previousJourneyMinutes','previousFareMinor','previousServiceStatus','changedScheduleFields',
      'latitude','longitude','fareStatus','timetableSource','dataCadence','serviceStatus','routeStatus',
      'snapshotId'
    ]<>'{}'::jsonb
    or exists(select 1 from jsonb_each(p_event->'changes') c where
      jsonb_typeof(c.value) in ('object','array') or
      (jsonb_typeof(c.value)='string' and length(c.value#>>'{}')>200))
    or pg_column_size(p_event->'provenance')>1024 or pg_column_size(p_event->'changes')>2048
    then raise exception 'Invalid proactive event'; end if;
  if (select count(*) from jsonb_array_elements_text(p_event->'changedFields')) not between 1 and 16
    or exists(select value from jsonb_array_elements_text(p_event->'changedFields')
      where length(btrim(value)) not between 1 and 64)
    or (select count(*) from jsonb_array_elements_text(p_event->'changedFields')) <>
      (select count(distinct value) from jsonb_array_elements_text(p_event->'changedFields'))
    then raise exception 'Invalid proactive event'; end if;
  if p_event->>'category'='transport' and p_event->>'subjectType'<>'transport'
    then raise exception 'Invalid proactive event'; end if;

  key_id:=(p_event->>'idempotencyKey')::uuid;
  insert into cribwise_monitoring.events(
    contract_version,idempotency_key,category,subject_type,subject_id,owner_id,group_id,property_id,
    previous_version,current_version,changed_fields,occurred_at,provenance,changes)
  values(
    'kw1607.1',key_id,p_event->>'category',p_event->>'subjectType',p_event->>'subjectId',
    nullif(p_event->>'ownerId','')::uuid,nullif(p_event->>'groupId','')::uuid,
    nullif(p_event->>'propertyId','')::uuid,nullif(p_event->>'previousVersion',''),
    nullif(p_event->>'currentVersion',''),
    array(select jsonb_array_elements_text(p_event->'changedFields')),
    (p_event->>'occurredAt')::timestamptz,p_event->'provenance',p_event->'changes'
  ) on conflict(idempotency_key) do nothing returning id into v_event_id;

  if v_event_id is null then
    select * into existing from cribwise_monitoring.events where idempotency_key=key_id;
    if existing.contract_version<>'kw1607.1' or existing.category<>p_event->>'category'
      or existing.subject_type<>p_event->>'subjectType'
      or existing.subject_id<>p_event->>'subjectId'
      or existing.owner_id is distinct from nullif(p_event->>'ownerId','')::uuid
      or existing.group_id is distinct from nullif(p_event->>'groupId','')::uuid
      or existing.property_id is distinct from nullif(p_event->>'propertyId','')::uuid
      or existing.previous_version is distinct from nullif(p_event->>'previousVersion','')
      or existing.current_version is distinct from nullif(p_event->>'currentVersion','')
      or existing.changed_fields<>array(select jsonb_array_elements_text(p_event->'changedFields'))
      or existing.occurred_at is distinct from (p_event->>'occurredAt')::timestamptz
      or existing.changes<>p_event->'changes' or existing.provenance<>p_event->'provenance'
      then raise exception 'Proactive event idempotency conflict'; end if;
    v_event_id:=existing.id;
  end if;
  insert into cribwise_jobs.queue(job_type,event_id,processing_version,idempotency_key,priority,
    max_attempts,backoff_seconds,scheduled_at)
  values('process_intelligence_event',v_event_id,'kw1607.1',v_event_id,50,5,15,clock_timestamp())
  on conflict(event_id) where event_id is not null do nothing;
  return v_event_id;
end $$;
revoke all on function cribwise_monitoring.publish_kw1607_event(jsonb)
  from public,anon,authenticated,service_role;

create function private.publish_personal_monitor_event(
  p_category text,p_subject_id text,p_owner uuid,p_property uuid,
  p_previous text,p_current text,p_fields text[],p_provenance jsonb,p_changes jsonb
) returns uuid language sql security definer set search_path='' as $$
  select cribwise_monitoring.publish_kw1607_event(jsonb_build_object(
    'version','kw1607.1','idempotencyKey',gen_random_uuid(),
    'category',p_category,'subjectType',p_category,'subjectId',p_subject_id,
    'ownerId',p_owner,'groupId',null,'propertyId',p_property,
    'previousVersion',p_previous,'currentVersion',p_current,'changedFields',to_jsonb(p_fields),
    'occurredAt',clock_timestamp(),'provenance',p_provenance,'changes',p_changes))
$$;
revoke all on function private.publish_personal_monitor_event(text,text,uuid,uuid,text,text,text[],jsonb,jsonb)
  from public,anon,authenticated,service_role;

create function cribwise_monitoring.create_profile_subscription(
  p_profile_id uuid,p_expires_at timestamptz default (clock_timestamp()+interval '90 days')
) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid:=(select auth.uid()); result uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_expires_at is null or p_expires_at<=clock_timestamp()
    or p_expires_at>clock_timestamp()+interval '365 days' then raise exception 'Invalid expiry'; end if;
  if not exists(select 1 from public.cribwise_housing_profiles p
    where p.id=p_profile_id and p.account_id=who and p.recommendations_enabled)
    then raise exception 'Subscription target unavailable'; end if;
  insert into cribwise_monitoring.subscriptions(account_id,target_type,profile_id,expires_at)
    values(who,'profile',p_profile_id,p_expires_at) returning id into result;
  return result;
end $$;
revoke all on function cribwise_monitoring.create_profile_subscription(uuid,timestamptz)
  from public,anon,authenticated,service_role;

create function cribwise_monitoring.list_profile_subscriptions()
returns table(id uuid,profile_id uuid,status text,created_at timestamptz,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
  select s.id,s.profile_id,s.status,s.created_at,s.expires_at
  from cribwise_monitoring.subscriptions s
  join public.cribwise_housing_profiles p on p.id=s.profile_id and p.account_id=auth.uid()
  where s.target_type='profile' and s.account_id=auth.uid()
$$;
revoke all on function cribwise_monitoring.list_profile_subscriptions()
  from public,anon,authenticated,service_role;

create function public.create_cribwise_monitor_profile_subscription(
  p_profile_id uuid,p_expires_at timestamptz default (clock_timestamp()+interval '90 days')
) returns uuid language sql security definer set search_path='' as $$
  select cribwise_monitoring.create_profile_subscription(p_profile_id,p_expires_at)
$$;
create function public.list_cribwise_monitor_profile_subscriptions()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at desc,s.id),'[]'::jsonb)
  from cribwise_monitoring.list_profile_subscriptions() s
$$;
revoke all on function public.create_cribwise_monitor_profile_subscription(uuid,timestamptz),
  public.list_cribwise_monitor_profile_subscriptions() from public,anon;
grant execute on function public.create_cribwise_monitor_profile_subscription(uuid,timestamptz),
  public.list_cribwise_monitor_profile_subscriptions() to authenticated;

create function public.record_cribwise_monitor_financial_snapshot(
  p_profile_id uuid,p_scenario_id uuid,p_currency text,
  p_monthly_total_minor bigint,p_cost_inputs jsonb,p_calculation_version text,
  p_observed_at timestamptz default clock_timestamp(),p_valid_until timestamptz default null,
  p_property_id uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid:=(select auth.uid());
begin
  if who is null or not exists(select 1 from public.cribwise_housing_profiles p
    where p.id=p_profile_id and p.account_id=who)
    then raise exception 'Profile unavailable'; end if;
  return cribwise_monitoring.record_financial_snapshot(
    p_profile_id,p_scenario_id,p_property_id,p_currency,p_monthly_total_minor,
    p_cost_inputs,p_calculation_version,p_observed_at,p_valid_until);
end $$;
revoke all on function public.record_cribwise_monitor_financial_snapshot(
  uuid,uuid,text,bigint,jsonb,text,timestamptz,timestamptz,uuid) from public,anon;
grant execute on function public.record_cribwise_monitor_financial_snapshot(
  uuid,uuid,text,bigint,jsonb,text,timestamptz,timestamptz,uuid) to authenticated;

create function cribwise_monitoring.process_profile_event(p_event_id uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare
  e cribwise_monitoring.events;
  s cribwise_monitoring.subscriptions;
  profile public.cribwise_housing_profiles;
  constraint_item jsonb;
  constraint_results jsonb;
  result jsonb;
  fact jsonb;
  constraint_status text;
  satisfied_count integer;
  violated_count integer;
  unknown_count integer;
  applicable_count integer;
  location_matches boolean;
  changed_inputs text;
  affected integer:=0;
  availability text;
begin
  select * into e from cribwise_monitoring.events where id=p_event_id;
  if not found then raise exception 'Event unavailable'; end if;

  for s in select * from cribwise_monitoring.subscriptions
    where target_type='profile' and status='active'
      and expires_at>clock_timestamp() and (e.owner_id is null or account_id=e.owner_id)
  loop
    select * into profile from public.cribwise_housing_profiles p
      where p.id=s.profile_id and p.account_id=s.account_id and p.recommendations_enabled;
    if not found or e.occurred_at<s.updated_at then continue; end if;
    if e.property_id is not null
      and not cribwise_monitoring.can_view_property(e.property_id,s.account_id) then continue; end if;

    result:='{}'::jsonb;
    if e.category='listing' then
      if coalesce(e.changes->>'published','true')<>'true'
        and e.changes->>'currentAvailability' not in ('reported_available','confirmed_available')
        then continue; end if;
      constraint_results:='[]'::jsonb;
      satisfied_count:=0; violated_count:=0; unknown_count:=0; applicable_count:=0;
      for constraint_item in
        select value from jsonb_array_elements(profile.hard_constraints)
      loop
        fact:=case constraint_item->>'field'
          when 'weekly_rent' then case when e.changes->'currentAmountMinor' is null then null
            else to_jsonb((e.changes->>'currentAmountMinor')::numeric/100) end
          when 'bedrooms' then e.changes->'beds'
          when 'area' then e.changes->'area'
          else null end;
        constraint_status:='unknown';
        if fact is not null and jsonb_typeof(constraint_item->'value')=jsonb_typeof(fact) then
          constraint_status:=case
            when constraint_item->>'operator'='equals'
              and fact=constraint_item->'value' then 'satisfied'
            when constraint_item->>'operator'='equals' then 'violated'
            when jsonb_typeof(fact)='number' and jsonb_typeof(constraint_item->'value')='number'
              and constraint_item->>'operator'='at_least'
              and (fact#>>'{}')::numeric >= (constraint_item->'value'#>>'{}')::numeric then 'satisfied'
            when jsonb_typeof(fact)='number' and jsonb_typeof(constraint_item->'value')='number'
              and constraint_item->>'operator'='at_most'
              and (fact#>>'{}')::numeric <= (constraint_item->'value'#>>'{}')::numeric then 'satisfied'
            when jsonb_typeof(fact)='number' and jsonb_typeof(constraint_item->'value')='number'
              and constraint_item->>'operator' in ('at_least','at_most') then 'violated'
            else 'unknown' end;
        end if;
        constraint_results:=constraint_results||jsonb_build_array(jsonb_build_object(
          'id',left(coalesce(constraint_item->>'id',''),64),
          'field',constraint_item->>'field','status',constraint_status));
        if constraint_status='satisfied' then satisfied_count:=satisfied_count+1;
        elsif constraint_status='violated' then violated_count:=violated_count+1;
        else unknown_count:=unknown_count+1; end if;
        applicable_count:=applicable_count+1;
      end loop;
      location_matches:=case when jsonb_array_length(profile.preferred_areas)=0 then null
        else exists(select 1 from jsonb_array_elements_text(profile.preferred_areas) a
          where lower(btrim(a))=lower(btrim(coalesce(e.changes->>'area','')))) end;
      result:=jsonb_build_object(
        'kind','property_match','profileVersion',profile.version,
        'constraintResults',constraint_results,
        'satisfiedConstraints',satisfied_count,'violatedConstraints',violated_count,
        'unknownConstraints',unknown_count,'applicableConstraints',applicable_count,
        'preferredArea',case when location_matches is null then 'not_set'
          when location_matches then 'matched' else 'not_matched' end);
      availability:=case
        when e.changes->>'currentAvailability'='confirmed_available'
          and e.provenance->>'validUntil' is not null
          and (e.provenance->>'validUntil')::timestamptz>clock_timestamp() then 'confirmed_available'
        when e.changes->>'currentAvailability'='confirmed_available' then 'outdated'
        when e.changes->>'currentAvailability'='reported_available' then 'reported_unverified'
        else 'not_applicable' end;
    elsif e.category='community' then
      if e.changes->>'status'<>'published' or not exists(
        select 1 from kw_community.extraction_candidates c
        join kw_community.entries ce on ce.id=c.entry_id and ce.state='published'
        join kw_community.processing_permissions p on p.entry_id=ce.id and p.account=ce.author
        where c.id=case
          when e.provenance->>'sourceId' ~*
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then (e.provenance->>'sourceId')::uuid else null end
          and p.purpose='property_intelligence' and p.publish_permission and p.intelligence_permission
          and p.withdrawn_at is null
      ) then continue; end if;
      if jsonb_array_length(profile.preferred_areas)>0 and not exists(
        select 1 from public.cribwise_property_addresses a
        cross join lateral jsonb_array_elements_text(profile.preferred_areas) wanted
        where a.property_id=e.property_id and a.valid_until is null
          and lower(btrim(wanted)) in (
            lower(btrim(coalesce(a.locality,''))),lower(btrim(coalesce(a.region,''))),
            lower(btrim(coalesce(a.postcode,''))))
      ) then continue; end if;
      result:=jsonb_build_object('kind','community_observation',
        'verification',e.provenance->>'verification',
        'observedAt',e.provenance->>'observedAt',
        'validUntil',e.provenance->>'validUntil',
        'limitation','Community observation; not an official property fact.');
      availability:='not_applicable';
    elsif e.category='financial' then
      if e.changes->>'profileId' is distinct from profile.id::text then continue; end if;
      result:=jsonb_build_object(
        'kind','financial_change','monthlyDeltaMinor',e.changes->'monthlyDeltaMinor',
        'changePercent',e.changes->'changePercent','changedInputs',e.changes->>'changedInputs',
        'calculationVersion',e.changes->>'calculationVersion',
        'explanation',e.changes->>'explanation');
      availability:='not_applicable';
    elsif e.category='transport' then
      if e.changes->>'profileId' is distinct from profile.id::text then
        if not exists(
          select 1
          from jsonb_array_elements(profile.destination_preferences) d
          join kw_location.location_records l
            on l.id=case
              when d->>'locationId' ~*
                '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                then (d->>'locationId')::uuid
              else null end
              and l.retired_at is null
          where l.latitude is not null and e.changes->>'latitude' is not null
            and 6371000*acos(least(1,greatest(-1,
              sin(radians(l.latitude::double precision))*sin(radians((e.changes->>'latitude')::double precision))+
              cos(radians(l.latitude::double precision))*cos(radians((e.changes->>'latitude')::double precision))*
              cos(radians(l.longitude::double precision)-
                radians((e.changes->>'longitude')::double precision))
            )))<=2000
        ) then continue; end if;
      end if;
      result:=jsonb_build_object('kind','transport_change',
        'serviceStatus',e.changes->>'serviceStatus','journeyMinutes',e.changes->'journeyMinutes',
        'previousJourneyMinutes',e.changes->'previousJourneyMinutes',
        'fareStatus',e.changes->>'fareStatus','currentAmountMinor',e.changes->'currentAmountMinor',
        'previousAmountMinor',e.changes->'previousFareMinor',
        'currency',e.changes->>'currency','dataCadence',coalesce(e.changes->>'dataCadence','periodic'),
        'timetableSource',e.changes->>'timetableSource',
        'previousServiceStatus',e.changes->>'previousServiceStatus',
        'changedScheduleFields',e.changes->>'changedScheduleFields',
        'observedAt',e.provenance->>'observedAt','validUntil',e.provenance->>'validUntil');
      availability:='not_applicable';
    elsif e.category='comparison' then
      if e.changes->>'profileId' is distinct from profile.id::text then continue; end if;
      result:=jsonb_build_object('kind','decision_change',
        'topCandidate',e.changes->>'topCandidate',
        'previousTopCandidate',e.changes->>'previousTopCandidate',
        'suitability',e.changes->'suitability',
        'previousSuitability',e.changes->'previousSuitability',
        'constraintStatus',e.changes->>'constraintStatus',
        'previousConstraintStatus',e.changes->>'previousConstraintStatus',
        'evidenceCoverage',e.changes->'evidenceCoverage',
        'previousEvidenceCoverage',e.changes->'previousEvidenceCoverage',
        'explanation',e.changes->>'explanation');
      availability:='not_applicable';
    else continue;
    end if;

    insert into cribwise_monitoring.alerts(subscription_id,account_id,event_id,change_status,match_result)
      values(s.id,s.account_id,e.id,availability,result)
      on conflict(subscription_id,event_id) do update set match_result=excluded.match_result;
    if found then affected:=affected+1; end if;
  end loop;
  return affected;
end $$;
revoke all on function cribwise_monitoring.process_profile_event(uuid)
  from public,anon,authenticated,service_role;

create function cribwise_monitoring.record_financial_snapshot(
  p_profile_id uuid,p_scenario_id uuid,p_property_id uuid,p_currency text,
  p_monthly_total_minor bigint,p_cost_inputs jsonb,p_calculation_version text,
  p_observed_at timestamptz default clock_timestamp(),p_valid_until timestamptz default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  profile public.cribwise_housing_profiles;
  previous cribwise_monitoring.financial_snapshots;
  snapshot_id uuid:=gen_random_uuid();
  changed_inputs text[];
  delta_minor bigint;
  change_percent numeric;
  provenance jsonb;
  explanation text;
begin
  select * into profile from public.cribwise_housing_profiles where id=p_profile_id for update;
  if not found or not profile.recommendations_enabled
    or p_currency !~ '^[A-Z]{3}$'
    or p_monthly_total_minor is null or p_monthly_total_minor not between 0 and 9007199254740991
    or jsonb_typeof(p_cost_inputs)<>'object' or pg_column_size(p_cost_inputs)>1800
    or length(btrim(p_calculation_version)) not between 1 and 80
    or p_observed_at is null or not isfinite(p_observed_at)
    or (p_valid_until is not null and p_valid_until<=p_observed_at)
    then raise exception 'Invalid financial snapshot'; end if;
  if (select count(*) from jsonb_each(p_cost_inputs))>20
    or exists(select 1 from jsonb_each(p_cost_inputs) i where length(i.key) not between 1 and 48
      or jsonb_typeof(i.value) in ('object','array')
      or (jsonb_typeof(i.value)='string' and length(i.value#>>'{}')>120))
    then raise exception 'Invalid financial inputs'; end if;
  if p_property_id is not null and not cribwise_monitoring.can_view_property(p_property_id,profile.account_id)
    then raise exception 'Property unavailable'; end if;
  perform pg_advisory_xact_lock(hashtext(profile.account_id::text),hashtext(p_scenario_id::text));
  select * into previous from cribwise_monitoring.financial_snapshots f
    where f.owner_id=profile.account_id and f.profile_id=profile.id and f.scenario_id=p_scenario_id
    order by f.created_at desc,f.id desc limit 1 for update;
  insert into cribwise_monitoring.financial_snapshots(
    id,owner_id,profile_id,scenario_id,property_id,calculation_version,currency,
    monthly_total_minor,cost_inputs,observed_at,valid_until)
  values(snapshot_id,profile.account_id,profile.id,p_scenario_id,p_property_id,p_calculation_version,
    p_currency,p_monthly_total_minor,p_cost_inputs,p_observed_at,p_valid_until);
  if not found or previous.id is null or previous.currency<>p_currency then return snapshot_id; end if;

  select coalesce(array_agg(k order by k) filter(where previous.cost_inputs->k is distinct from p_cost_inputs->k),'{}')
    into changed_inputs
    from (select key as k from jsonb_each(previous.cost_inputs)
      union select key from jsonb_each(p_cost_inputs)) inputs;
  delta_minor:=p_monthly_total_minor-previous.monthly_total_minor;
  change_percent:=round(abs(delta_minor)::numeric*100/greatest(previous.monthly_total_minor,1),2);
  if delta_minor=0 or change_percent<10 then return snapshot_id; end if;
  changed_inputs:=changed_inputs[1:12];
  explanation:=format('Calculated monthly total changed by %s minor units %s; monthly change %s%%; changed inputs: %s.',
    delta_minor,p_currency,change_percent,
    coalesce(nullif(array_to_string(changed_inputs,', '),''),'calculated inputs'));
  explanation:=left(explanation,200);
  provenance:=jsonb_build_object('sourceType','calculated','sourceId',snapshot_id,
  'sourceRevision',p_calculation_version,'verification','unknown',
    'observedAt',p_observed_at,'validUntil',p_valid_until);
  perform private.publish_personal_monitor_event('financial',p_scenario_id::text,profile.account_id,
    p_property_id,previous.id::text,snapshot_id::text,
    array['monthly_total','calculation_version']||changed_inputs,provenance,
    jsonb_build_object('profileId',profile.id,'scenarioId',p_scenario_id,
      'previousAmountMinor',previous.monthly_total_minor,'currentAmountMinor',p_monthly_total_minor,
      'monthlyDeltaMinor',delta_minor,'currency',p_currency,'period','month',
      'changePercent',change_percent,      'changedInputs',left(array_to_string(changed_inputs,','),180),
      'calculationVersion',p_calculation_version,'previousCalculationVersion',previous.calculation_version,
      'explanation',explanation,'status','updated'));
  return snapshot_id;
end $$;
revoke all on function cribwise_monitoring.record_financial_snapshot(
  uuid,uuid,uuid,text,bigint,jsonb,text,timestamptz,timestamptz)
  from public,anon,authenticated,service_role;

create function cribwise_monitoring.record_decision_snapshot(
  p_profile_id uuid,p_comparison_id text,p_evidence_version text,
  p_calculation_version text,p_results jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  profile public.cribwise_housing_profiles;
  prior cribwise_monitoring.decision_snapshots;
  current_id uuid:=gen_random_uuid();
  old_top jsonb;
  new_top jsonb;
  changed text[]:='{}';
  explanation text;
  event_changes jsonb;
begin
  select * into profile from public.cribwise_housing_profiles where id=p_profile_id for update;
  if not found or not profile.recommendations_enabled
    or length(btrim(p_comparison_id)) not between 1 and 200
    or length(btrim(p_evidence_version)) not between 1 and 80
    or length(btrim(p_calculation_version)) not between 1 and 80
    or jsonb_typeof(p_results)<>'array' or jsonb_array_length(p_results) not between 1 and 10
    or pg_column_size(p_results)>8192
    or not exists(select 1 from public.cribwise_library l
      where l.user_id=profile.account_id and l.kind='comparison' and l.item_id=p_comparison_id)
    then raise exception 'Invalid decision snapshot'; end if;
  if exists(select 1 from jsonb_array_elements(p_results) r where
    jsonb_typeof(r)<>'object' or
    r - array['candidateId','rank','suitability','constraintStatus','evidenceCoverage']<>'{}'::jsonb
    or not (r ?& array['candidateId','rank','suitability','constraintStatus','evidenceCoverage'])
    or jsonb_typeof(r->'candidateId')<>'string' or length(r->>'candidateId') not between 1 and 120
    or jsonb_typeof(r->'rank')<>'number' or (r->>'rank') !~ '^[1-9][0-9]?$'
    or (r->>'rank')::integer>10
    or jsonb_typeof(r->'suitability')<>'number'
    or (r->>'suitability')::numeric not between 0 and 1
    or r->>'constraintStatus' not in ('satisfied','violated','unknown','not_applicable')
    or jsonb_typeof(r->'evidenceCoverage')<>'number'
    or (r->>'evidenceCoverage')::numeric not between 0 and 100)
    then raise exception 'Invalid decision results'; end if;
  if (select count(distinct r->>'candidateId') from jsonb_array_elements(p_results) r)
      < jsonb_array_length(p_results)
    or (select count(distinct r->>'rank') from jsonb_array_elements(p_results) r)
      < jsonb_array_length(p_results)
    or (select min((r->>'rank')::integer) from jsonb_array_elements(p_results) r)<>1
    or (select max((r->>'rank')::integer) from jsonb_array_elements(p_results) r)
      <>jsonb_array_length(p_results)
    then raise exception 'Invalid decision results'; end if;

  perform pg_advisory_xact_lock(hashtext(profile.account_id::text),hashtext(p_comparison_id));
  select * into prior from cribwise_monitoring.decision_snapshots d
    where d.owner_id=profile.account_id and d.profile_id=profile.id and d.comparison_id=p_comparison_id
    order by d.created_at desc,d.id desc limit 1 for update;
  insert into cribwise_monitoring.decision_snapshots(
    id,owner_id,profile_id,comparison_id,profile_version,evidence_version,calculation_version,results)
  values(current_id,profile.account_id,profile.id,p_comparison_id,profile.version,
    p_evidence_version,p_calculation_version,p_results);
  if prior.id is null then return current_id; end if;

  select r into old_top from jsonb_array_elements(prior.results) r where (r->>'rank')::integer=1;
  select r into new_top from jsonb_array_elements(p_results) r where (r->>'rank')::integer=1;
  if exists(select 1 from jsonb_array_elements(prior.results) old_item
    where not exists(select 1 from jsonb_array_elements(p_results) new_item
      where new_item->>'candidateId'=old_item->>'candidateId'
        and new_item->>'rank'=old_item->>'rank'))
    or exists(select 1 from jsonb_array_elements(p_results) new_item
      where not exists(select 1 from jsonb_array_elements(prior.results) old_item
        where old_item->>'candidateId'=new_item->>'candidateId'
          and old_item->>'rank'=new_item->>'rank')) then
    changed:=array_append(changed,'ranking');
  end if;
  if exists(select 1 from jsonb_array_elements(p_results) new_item
    join jsonb_array_elements(prior.results) old_item
      on old_item->>'candidateId'=new_item->>'candidateId'
    where old_item->'suitability' is distinct from new_item->'suitability') then
    changed:=array_append(changed,'suitability');
  end if;
  if exists(select 1 from jsonb_array_elements(p_results) new_item
    join jsonb_array_elements(prior.results) old_item
      on old_item->>'candidateId'=new_item->>'candidateId'
    where old_item->>'constraintStatus' is distinct from new_item->>'constraintStatus') then
    changed:=array_append(changed,'constraints');
  end if;
  if exists(select 1 from jsonb_array_elements(p_results) new_item
    join jsonb_array_elements(prior.results) old_item
      on old_item->>'candidateId'=new_item->>'candidateId'
    where old_item->'evidenceCoverage' is distinct from new_item->'evidenceCoverage')
    or prior.evidence_version<>p_evidence_version then
    changed:=array_append(changed,'evidence');
  end if;
  if prior.profile_version<>profile.version then changed:=array_append(changed,'preferences'); end if;
  if prior.calculation_version<>p_calculation_version then changed:=array_append(changed,'calculation'); end if;
  if cardinality(changed)=0 then return current_id; end if;

  explanation:=case
    when old_top->>'candidateId' is distinct from new_top->>'candidateId'
      then format('Top-ranked option changed from %s to %s; changed factors: %s.',
        left(old_top->>'candidateId',48),left(new_top->>'candidateId',48),array_to_string(changed,', '))
    else format('Top-ranked option %s changed; changed factors: %s.',
      left(new_top->>'candidateId',64),array_to_string(changed,', ')) end;
  event_changes:=jsonb_build_object(
    'profileId',profile.id,'topCandidate',new_top->>'candidateId',
    'previousTopCandidate',old_top->>'candidateId','suitability',new_top->'suitability',
    'previousSuitability',old_top->'suitability','constraintStatus',new_top->>'constraintStatus',
    'previousConstraintStatus',old_top->>'constraintStatus',
    'evidenceCoverage',new_top->'evidenceCoverage',
    'previousEvidenceCoverage',old_top->'evidenceCoverage',
    'evidenceVersion',p_evidence_version,'previousEvidenceVersion',prior.evidence_version,
    'calculationVersion',p_calculation_version,'previousCalculationVersion',prior.calculation_version,
    'changedInputs',array_to_string(changed,','),'explanation',left(explanation,200),'status','updated');
  perform private.publish_personal_monitor_event('comparison',p_comparison_id,profile.account_id,null,
    prior.id::text,current_id::text,changed,
    jsonb_build_object('sourceType','calculated','sourceId',current_id,
      'sourceRevision',p_calculation_version,'verification','unknown',
      'observedAt',clock_timestamp(),'validUntil',null),event_changes);
  return current_id;
end $$;
revoke all on function cribwise_monitoring.record_decision_snapshot(uuid,text,text,text,jsonb)
  from public,anon,authenticated,service_role;

create function private.capture_transport_schedule_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  stop_record kw_transport.stops;
  previous kw_transport.schedule_snapshots;
  cadence text;
  verification text;
  changed_timetable text[];
  fields text[];
begin
  select * into previous from kw_transport.schedule_snapshots s
    where s.id<>new.id and s.provider_id=new.provider_id
      and s.stop_id is not distinct from new.stop_id
      and s.route_reference is not distinct from new.route_reference
      and s.direction is not distinct from new.direction
      and s.created_at<new.created_at
    order by s.created_at desc,s.id desc limit 1;
  if not found then return new; end if;
  select coalesce(array_agg(k order by k) filter(
    where previous.departure_timetable->k is distinct from new.departure_timetable->k),'{}')
    into changed_timetable
    from (select key as k from jsonb_each(previous.departure_timetable)
      union select key from jsonb_each(new.departure_timetable)) keys;
  fields:=array_remove(array[
    case when cardinality(changed_timetable)>0 then 'schedule' end,
    case when previous.service_status is distinct from new.service_status then 'service_status' end,
    case when row(previous.valid_from,previous.valid_until) is distinct from
      row(new.valid_from,new.valid_until) then 'validity' end
  ],null);
  if cardinality(fields)=0 then return new; end if;
  select * into stop_record from kw_transport.stops where id=new.stop_id;
  select case when schedule_source='real_time' then 'real_time'
      when schedule_source='scheduled' then 'periodic' else 'periodic' end
    into cadence from kw_transport.providers where id=new.provider_id;
  verification:=case when new.service_status='real_time' then 'corroborated'
    when new.service_status='scheduled' then 'unverified' else 'unknown' end;
  perform private.publish_personal_monitor_event('transport',new.id::text,null,null,
    previous.id::text,md5(to_jsonb(new)::text),fields,
    jsonb_build_object(    'sourceType','provider','sourceId',null,
      'sourceRevision',new.id::text,'verification',verification,
      'observedAt',coalesce(new.observed_at,new.created_at),'validUntil',new.valid_until),
    jsonb_build_object('locationId',null,'latitude',stop_record.latitude,'longitude',stop_record.longitude,
      'serviceStatus',new.service_status,'previousServiceStatus',previous.service_status,
      'changedScheduleFields',left(array_to_string(changed_timetable[1:12],','),180),
      'timetableSource',cadence,'dataCadence',cadence,
      'status','updated','snapshotId',new.id));
  return new;
end $$;
revoke all on function private.capture_transport_schedule_change()
  from public,anon,authenticated,service_role;
create trigger proactive_transport_schedule_change after insert or update on kw_transport.schedule_snapshots
  for each row execute function private.capture_transport_schedule_change();

create function private.capture_transport_journey_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  cadence text;
  previous kw_transport.journey_snapshots;
  previous_minutes integer;
  current_minutes integer;
  fields text[];
begin
  select * into previous from kw_transport.journey_snapshots j
    where j.id<>new.id and j.provider_id=new.provider_id
      and j.origin_label=new.origin_label and j.destination_label=new.destination_label
      and j.origin_latitude is not distinct from new.origin_latitude
      and j.origin_longitude is not distinct from new.origin_longitude
      and j.destination_latitude is not distinct from new.destination_latitude
      and j.destination_longitude is not distinct from new.destination_longitude
      and (j.departure_at is null or new.departure_at is null
        or date_trunc('day',j.departure_at)=date_trunc('day',new.departure_at))
      and j.created_at<new.created_at
    order by j.created_at desc,j.id desc limit 1;
  if not found then return new; end if;
  previous_minutes:=case when previous.arrival_at is null or previous.departure_at is null
    then null else round(extract(epoch from (previous.arrival_at-previous.departure_at))/60)::integer end;
  current_minutes:=case when new.arrival_at is null or new.departure_at is null
    then null else round(extract(epoch from (new.arrival_at-new.departure_at))/60)::integer end;
  fields:=array_remove(array[
    case when row(previous.status,previous_minutes) is distinct from row(new.status,current_minutes)
      then 'journey_feasibility' end,
    case when row(previous.fare_status,previous.fare_minor,previous.currency)
      is distinct from row(new.fare_status,new.fare_minor,new.currency) then 'fare' end
  ],null);
  if cardinality(fields)=0 then return new; end if;
  select case when schedule_source='real_time' then 'real_time' else 'periodic' end
    into cadence from kw_transport.providers where id=new.provider_id;
  perform private.publish_personal_monitor_event('transport',new.id::text,null,null,
    previous.id::text,md5(to_jsonb(new)::text),fields,
    jsonb_build_object('sourceType','provider','sourceId',null,
      'sourceRevision',new.id::text,'verification',case
        when new.fare_status='confirmed' then 'confirmed' else 'unverified' end,
      'observedAt',new.created_at,'validUntil',null),
    jsonb_build_object('latitude',new.destination_latitude,'longitude',new.destination_longitude,
      'serviceStatus',new.status,'previousServiceStatus',previous.status,
      'journeyMinutes',current_minutes,'previousJourneyMinutes',previous_minutes,
      'previousFareMinor',previous.fare_minor,
      'fareStatus',new.fare_status,'currentAmountMinor',new.fare_minor,'currency',new.currency,
      'timetableSource',cadence,'dataCadence',cadence,'status','updated','snapshotId',new.id));
  return new;
end $$;
revoke all on function private.capture_transport_journey_change()
  from public,anon,authenticated,service_role;
create trigger proactive_transport_journey_change after insert on kw_transport.journey_snapshots
  for each row execute function private.capture_transport_journey_change();

create or replace function public.list_cribwise_monitor_alerts(p_limit integer default 50)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('matchResult',private_result.match_result)
    order by a.created_at desc,a.id),'[]'::jsonb)
  from cribwise_monitoring.list_alerts(p_limit) a
  join cribwise_monitoring.alerts private_result on private_result.id=a.id
$$;
revoke all on function public.list_cribwise_monitor_alerts(integer) from public,anon;
grant execute on function public.list_cribwise_monitor_alerts(integer) to authenticated;

commit;
