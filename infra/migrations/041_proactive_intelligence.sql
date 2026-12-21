begin;

create schema cribwise_monitoring;
revoke all on schema cribwise_monitoring from public,anon,authenticated,service_role;

create table cribwise_monitoring.events (
  id uuid primary key default gen_random_uuid(),
  contract_version text not null check(contract_version='kw1601.1'),
  idempotency_key uuid not null unique,
  category text not null check(category in (
    'listing','property','evidence','financial','community','location','preference','comparison')),
  subject_type text not null check(subject_type in (
    'listing','property','evidence','financial','community','location','preference','comparison')),
  subject_id text not null check(length(btrim(subject_id)) between 1 and 200),
  owner_id uuid references auth.users(id) on delete cascade,
  group_id uuid references public.cribwise_groups(id) on delete cascade,
  property_id uuid references public.cribwise_properties(id) on delete set null,
  previous_version text check(previous_version is null or length(previous_version)<=160),
  current_version text check(current_version is null or length(current_version)<=160),
  changed_fields text[] not null check(
    cardinality(changed_fields) between 1 and 16 and
    array_position(changed_fields,'') is null),
  occurred_at timestamptz not null check(isfinite(occurred_at)),
  provenance jsonb not null check(jsonb_typeof(provenance)='object' and pg_column_size(provenance)<=1024),
  changes jsonb not null check(
    jsonb_typeof(changes)='object' and pg_column_size(changes)<=2048),
  processing_status text not null default 'pending'
    check(processing_status in ('pending','processed')),
  processed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check((processing_status='processed')=(processed_at is not null))
);
create index proactive_events_pending on cribwise_monitoring.events(created_at,id)
  where processing_status='pending';
create index proactive_events_property on cribwise_monitoring.events(property_id,occurred_at desc);
alter table cribwise_monitoring.events enable row level security;
revoke all on cribwise_monitoring.events from public,anon,authenticated,service_role;

alter table cribwise_jobs.queue
  alter column scope_id drop not null,
  alter column property_id drop not null,
  add column event_id uuid references cribwise_monitoring.events(id) on delete cascade;
alter table cribwise_jobs.queue drop constraint queue_job_type_check;
alter table cribwise_jobs.queue drop constraint queue_scope_id_property_id_fkey;
alter table cribwise_jobs.queue
  add constraint queue_job_type_check check(job_type in (
    'resolve_property_identity','refresh_official_records','refresh_location',
    'process_community_observation','recalculate_derived_intelligence','invalidate_insights',
    'process_intelligence_event')),
  add constraint queue_event_type check((job_type='process_intelligence_event')=(event_id is not null)),
  add constraint queue_property_scope_pair check((scope_id is null)=(property_id is null)),
  add constraint queue_property_scope_fkey foreign key(scope_id,property_id)
    references public.cribwise_properties(scope_id,id) on delete cascade;
create unique index cribwise_job_event on cribwise_jobs.queue(event_id) where event_id is not null;
create index proactive_event_jobs on cribwise_jobs.queue(event_id) where event_id is not null;

create table cribwise_monitoring.subscriptions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check(target_type in ('property','comparison','search')),
  property_id uuid references public.cribwise_properties(id) on delete cascade,
  comparison_id text check(comparison_id is null or length(btrim(comparison_id)) between 1 and 200),
  group_id uuid references public.cribwise_groups(id) on delete cascade,
  search_filter jsonb check(search_filter is null or (
    jsonb_typeof(search_filter)='object' and pg_column_size(search_filter)<=2048 and
    search_filter - array['area','minRentMinor','maxRentMinor','currency','period','beds','source','locationId']='{}'::jsonb
  )),
  status text not null default 'active' check(status in ('active','paused','expired')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null check(isfinite(expires_at)),
  check(
    (target_type='property' and property_id is not null and comparison_id is null and group_id is null and search_filter is null)
    or (target_type='comparison' and property_id is null and comparison_id is not null and search_filter is null)
    or (target_type='search' and property_id is null and comparison_id is null and group_id is null and search_filter is not null)
  ),
  check(group_id is null or target_type='comparison'),
  check(search_filter is null or (
    (not search_filter ? 'area' or (jsonb_typeof(search_filter->'area')='string'
      and length(btrim(search_filter->>'area')) between 1 and 100))
    and (not search_filter ? 'minRentMinor' or (jsonb_typeof(search_filter->'minRentMinor')='number'
      and (search_filter->>'minRentMinor') ~ '^[0-9]{1,15}$'))
    and (not search_filter ? 'maxRentMinor' or (jsonb_typeof(search_filter->'maxRentMinor')='number'
      and (search_filter->>'maxRentMinor') ~ '^[0-9]{1,15}$'))
    and (not search_filter ? 'currency' or (jsonb_typeof(search_filter->'currency')='string'
      and search_filter->>'currency' ~ '^[A-Z]{3}$'))
    and (not search_filter ? 'period' or search_filter->>'period' in ('week','month','year','contract'))
    and (not search_filter ? 'beds' or (jsonb_typeof(search_filter->'beds')='number'
      and (search_filter->>'beds') ~ '^[1-9][0-9]{0,2}$'))
    and (not search_filter ? 'source' or (jsonb_typeof(search_filter->'source')='string'
      and length(search_filter->>'source') between 1 and 80))
    and (not search_filter ? 'locationId' or (jsonb_typeof(search_filter->'locationId')='string'
      and search_filter->>'locationId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
    and ((search_filter ?| array['minRentMinor','maxRentMinor'])=(search_filter ? 'currency'))
    and (not (search_filter ?& array['minRentMinor','maxRentMinor'])
      or (search_filter->>'minRentMinor')::numeric<=(search_filter->>'maxRentMinor')::numeric)
  ))
);
create index proactive_subscriptions_active on cribwise_monitoring.subscriptions(target_type,expires_at)
  where status='active';
create index proactive_subscriptions_property on cribwise_monitoring.subscriptions(property_id)
  where property_id is not null;
create index proactive_subscriptions_comparison on cribwise_monitoring.subscriptions(comparison_id,group_id)
  where comparison_id is not null;
alter table cribwise_monitoring.subscriptions enable row level security;
revoke all on cribwise_monitoring.subscriptions from public,anon,authenticated,service_role;

create table cribwise_monitoring.alerts (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references cribwise_monitoring.subscriptions(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references cribwise_monitoring.events(id) on delete cascade,
  change_status text not null check(change_status in (
    'confirmed_available','reported_unverified','outdated','not_applicable')),
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  unique(subscription_id,event_id)
);
create index proactive_alerts_unread on cribwise_monitoring.alerts(account_id,created_at desc)
  where read_at is null;
alter table cribwise_monitoring.alerts enable row level security;
revoke all on cribwise_monitoring.alerts from public,anon,authenticated,service_role;

create table cribwise_monitoring.dependencies (
  output_type text not null check(output_type in ('property_passport','true_cost','suitability','comparison')),
  output_id text not null check(length(btrim(output_id)) between 1 and 200),
  owner_id uuid references auth.users(id) on delete cascade,
  property_id uuid not null references public.cribwise_properties(id) on delete cascade,
  event_categories text[] not null check(
    cardinality(event_categories) between 1 and 8 and
    event_categories <@ array['listing','property','evidence','financial','community','location','preference','comparison']::text[]),
  calculation_version text not null check(length(btrim(calculation_version)) between 1 and 80),
  source_versions jsonb not null default '{}'::jsonb check(
    jsonb_typeof(source_versions)='object' and pg_column_size(source_versions)<=2048),
  status text not null default 'active' check(status in ('active','invalidated')),
  invalidated_by uuid references cribwise_monitoring.events(id) on delete set null,
  invalidated_at timestamptz,
  updated_at timestamptz not null default clock_timestamp(),
  primary key(output_type,output_id),
  check((status='invalidated')=(invalidated_at is not null))
);
create index proactive_dependencies_property on cribwise_monitoring.dependencies(property_id)
  where status='active';
alter table cribwise_monitoring.dependencies enable row level security;
revoke all on cribwise_monitoring.dependencies from public,anon,authenticated,service_role;

create function cribwise_monitoring.can_view_property(p_property uuid,p_account uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.cribwise_properties p
    join public.cribwise_property_scopes s on s.id=p.scope_id
    where p.id=p_property and p.retired_at is null
      and (s.visibility='public'
        or (s.visibility='private' and s.owner_id=p_account)
        or (s.visibility='group_shared' and exists(
          select 1 from public.cribwise_group_members m where m.group_id=s.group_id and m.user_id=p_account)))
  )
$$;
revoke all on function cribwise_monitoring.can_view_property(uuid,uuid) from public,anon,authenticated,service_role;

create function cribwise_monitoring.publish_event(p_event jsonb)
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
    or p_event->>'version'<>'kw1601.1'
    or p_event->>'category' not in ('listing','property','evidence','financial','community','location','preference','comparison')
    or p_event->>'subjectType' not in ('listing','property','evidence','financial','community','location','preference','comparison')
    or jsonb_typeof(p_event->'changedFields')<>'array'
    or jsonb_typeof(p_event->'provenance')<>'object'
    or (p_event->'provenance') - array['sourceType','sourceId','sourceRevision','verification','observedAt','validUntil']<>'{}'::jsonb
    or not (p_event->'provenance' ?& array['sourceType','sourceId','sourceRevision','verification','observedAt','validUntil'])
    or p_event->'provenance'->>'sourceType' not in ('official','listing','community','user_reported','calculated','provider','unknown')
    or p_event->'provenance'->>'verification' not in
      ('unverified','corroborated','independently_verified','confirmed','disputed','withdrawn','unknown')
    or jsonb_typeof(p_event->'changes')<>'object'
    or (p_event->'changes') - array[
      'previousAmountMinor','currentAmountMinor','currency','period','previousAvailability','currentAvailability',
      'validUntil','area','beds','source','published','propertyLevel','claimKey','verification','observedAt',
      'observedUntil','status','attribute','kind','canonicalKey','confidence','previousRevision','currentRevision'
    ]<>'{}'::jsonb
    or exists(select 1 from jsonb_each(p_event->'changes') c where
      jsonb_typeof(c.value) in ('object','array') or
      (jsonb_typeof(c.value)='string' and length(c.value#>>'{}')>200))
    or pg_column_size(p_event->'provenance')>1024 or pg_column_size(p_event->'changes')>2048
    then raise exception 'Invalid proactive event'; end if;
  if (select count(*) from jsonb_array_elements_text(p_event->'changedFields')) not between 1 and 16
    or exists(select value from jsonb_array_elements_text(p_event->'changedFields') where length(btrim(value)) not between 1 and 64)
    or (select count(*) from jsonb_array_elements_text(p_event->'changedFields')) <>
       (select count(distinct value) from jsonb_array_elements_text(p_event->'changedFields'))
    then raise exception 'Invalid proactive event'; end if;

  key_id:=(p_event->>'idempotencyKey')::uuid;
  insert into cribwise_monitoring.events(
    contract_version,idempotency_key,category,subject_type,subject_id,owner_id,group_id,property_id,
    previous_version,current_version,changed_fields,occurred_at,provenance,changes)
  values(
    p_event->>'version',key_id,p_event->>'category',p_event->>'subjectType',p_event->>'subjectId',
    nullif(p_event->>'ownerId','')::uuid,nullif(p_event->>'groupId','')::uuid,
    nullif(p_event->>'propertyId','')::uuid,nullif(p_event->>'previousVersion',''),
    nullif(p_event->>'currentVersion',''),
    array(select jsonb_array_elements_text(p_event->'changedFields')),
    (p_event->>'occurredAt')::timestamptz,p_event->'provenance',p_event->'changes'
  ) on conflict(idempotency_key) do nothing returning id into v_event_id;

  if v_event_id is null then
    select * into existing from cribwise_monitoring.events where idempotency_key=key_id;
    if existing.category<>p_event->>'category' or existing.subject_type<>p_event->>'subjectType'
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
  values('process_intelligence_event',v_event_id,'kw1602.1',v_event_id,50,5,15,clock_timestamp())
  on conflict(event_id) where event_id is not null do nothing;
  return v_event_id;
end $$;
revoke all on function cribwise_monitoring.publish_event(jsonb)
  from public,anon,authenticated,service_role;

drop function cribwise_jobs.claim(text[],integer);
create function cribwise_jobs.claim(p_types text[],p_limit integer)
returns table(id uuid,job_type text,scope_id uuid,property_id uuid,observation_id uuid,event_id uuid,
 processing_version text,idempotency_key uuid,attempts integer,lease_token uuid,lease_until timestamptz)
language plpgsql security definer set search_path='' as $$
declare
  expired record;
  slots integer;
begin
  if current_setting('transaction_isolation')<>'read committed' or p_limit is null or p_limit not between 1 and 4
    or coalesce(cardinality(p_types),0) not between 1 and 7 then raise exception 'Invalid claim'; end if;
  perform pg_advisory_xact_lock(311,1);
  for expired in select q.id,q.lease_token from cribwise_jobs.queue q
    where q.status='running' and q.lease_until<=clock_timestamp()
    order by q.lease_until limit 4 for update skip locked
  loop
    perform cribwise_jobs.settle(expired.id,expired.lease_token,'lease_expired');
  end loop;
  select 4-count(*) into slots from cribwise_jobs.queue q where q.status='running';
  if slots<=0 then return; end if;
  return query
  with due as (
    select q.id from cribwise_jobs.queue q
    where q.status in ('queued','retry') and q.scheduled_at<=statement_timestamp()
      and q.job_type=any(p_types)
    order by q.priority desc,q.scheduled_at,q.id
    limit least(slots,p_limit) for update skip locked
  )
  update cribwise_jobs.queue q set status='running',attempts=q.attempts+1,
    lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '30 seconds',
    updated_at=clock_timestamp()
  from due where q.id=due.id
  returning q.id,q.job_type,q.scope_id,q.property_id,q.observation_id,q.event_id,
    q.processing_version,q.idempotency_key,q.attempts,q.lease_token,q.lease_until;
end $$;
revoke all on function cribwise_jobs.claim(text[],integer) from public,anon,authenticated,service_role;

create function cribwise_monitoring.register_dependency(
  p_output_type text,p_output_id text,p_owner uuid,p_property uuid,
  p_categories text[],p_calculation_version text,p_source_versions jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path='' as $$
begin
  if p_output_type not in ('property_passport','true_cost','suitability','comparison')
    or p_property is null or p_categories is null or cardinality(p_categories) not between 1 and 8
    or p_calculation_version is null or jsonb_typeof(p_source_versions)<>'object'
    or pg_column_size(p_source_versions)>2048 then raise exception 'Invalid dependency'; end if;
  insert into cribwise_monitoring.dependencies(
    output_type,output_id,owner_id,property_id,event_categories,calculation_version,source_versions,
    status,invalidated_by,invalidated_at,updated_at)
  values(p_output_type,p_output_id,p_owner,p_property,p_categories,p_calculation_version,p_source_versions,
    'active',null,null,clock_timestamp())
  on conflict(output_type,output_id) do update set owner_id=excluded.owner_id,
    property_id=excluded.property_id,event_categories=excluded.event_categories,
    calculation_version=excluded.calculation_version,source_versions=excluded.source_versions,
    status='active',invalidated_by=null,invalidated_at=null,updated_at=clock_timestamp();
end $$;
revoke all on function cribwise_monitoring.register_dependency(text,text,uuid,uuid,text[],text,jsonb)
  from public,anon,authenticated,service_role;

create function cribwise_monitoring.process_event(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  e cribwise_monitoring.events;
  s cribwise_monitoring.subscriptions;
  affected integer:=0;
  invalidated integer:=0;
  scope uuid;
  current_status text;
begin
  select * into e from cribwise_monitoring.events where id=p_event_id for update;
  if not found then raise exception 'Event unavailable'; end if;
  if e.processing_status='processed' then
    return jsonb_build_object('status','already_processed','alerts',0,'invalidated',0);
  end if;

  update cribwise_monitoring.subscriptions set status='expired',updated_at=clock_timestamp()
    where status='active' and expires_at<=clock_timestamp();

  for s in select * from cribwise_monitoring.subscriptions
    where status='active' and expires_at>clock_timestamp()
  loop
    if e.occurred_at<s.updated_at then continue; end if;
    if e.owner_id is not null and e.owner_id<>s.account_id then continue; end if;
    if e.group_id is not null and not exists(
      select 1 from public.cribwise_group_members m where m.group_id=e.group_id and m.user_id=s.account_id
    ) then continue; end if;
    if e.category='community' and (
      e.changes->>'status'<>'published' or not exists(
        select 1 from kw_community.extraction_candidates c
        join kw_community.entries ce on ce.id=c.entry_id and ce.state='published'
        join kw_community.processing_permissions p on p.entry_id=ce.id and p.account=ce.author
        where c.id=case
          when e.provenance->>'sourceId' ~*
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then (e.provenance->>'sourceId')::uuid
          else null end
          and p.purpose='property_intelligence' and p.publish_permission and p.intelligence_permission
          and p.withdrawn_at is null
      )
    ) then continue; end if;
    if e.property_id is not null and not cribwise_monitoring.can_view_property(e.property_id,s.account_id)
      then continue; end if;

    if s.target_type='property' then
      if s.property_id is distinct from e.property_id then continue; end if;
    elsif s.target_type='comparison' then
      if e.category<>'comparison' or s.comparison_id<>e.subject_id
        or s.group_id is distinct from e.group_id then continue; end if;
      if s.group_id is null and not exists(
        select 1 from public.cribwise_library l
        where l.user_id=s.account_id and l.kind='comparison' and l.item_id=s.comparison_id
      ) then continue; end if;
    elsif s.target_type='search' then
      if e.category='location' then
        if s.search_filter->>'locationId' is distinct from e.subject_id then continue; end if;
      elsif e.category='listing' then
        if s.search_filter ? 'area' and
          lower(s.search_filter->>'area')<>lower(coalesce(e.changes->>'area','')) then continue; end if;
        if s.search_filter ? 'beds' and
          (e.changes->>'beds' is null or
            (e.changes->>'beds')::integer < (s.search_filter->>'beds')::integer) then continue; end if;
        if s.search_filter ? 'source' and
          s.search_filter->>'source'<>coalesce(e.changes->>'source','') then continue; end if;
        if s.search_filter ? 'currency' and
          s.search_filter->>'currency'<>coalesce(e.changes->>'currency','') then continue; end if;
        if s.search_filter ? 'period' and
          s.search_filter->>'period'<>coalesce(e.changes->>'period','') then continue; end if;
        if (s.search_filter ? 'minRentMinor' or s.search_filter ? 'maxRentMinor') and
          e.changes->>'currentAmountMinor' is null then continue; end if;
        if s.search_filter ? 'minRentMinor' and
          (e.changes->>'currentAmountMinor')::numeric < (s.search_filter->>'minRentMinor')::numeric
          then continue; end if;
        if s.search_filter ? 'maxRentMinor' and
          (e.changes->>'currentAmountMinor')::numeric > (s.search_filter->>'maxRentMinor')::numeric
          then continue; end if;
        if e.changes ? 'published' and e.changes->>'published'<>'true'
          and e.changes->>'previousAvailability'<>'reported_available' then continue; end if;
        if e.property_id is not null then
          if not exists(
            select 1 from public.cribwise_properties p
            join public.cribwise_property_scopes ps on ps.id=p.scope_id
            where p.id=e.property_id and (ps.visibility='public'
              or (ps.visibility='private' and ps.owner_id=s.account_id)
              or (ps.visibility='group_shared' and exists(
                select from public.cribwise_group_members m where m.group_id=ps.group_id and m.user_id=s.account_id)))
          ) then continue; end if;
        elsif e.owner_id is not null or e.group_id is not null then continue;
        end if;
      else continue;
      end if;
    end if;

    current_status:=case
      when e.changes->>'currentAvailability'='confirmed_available'
        and e.provenance->>'validUntil' is not null
        and (e.provenance->>'validUntil')::timestamptz>clock_timestamp() then 'confirmed_available'
      when e.changes->>'currentAvailability'='confirmed_available' then 'outdated'
      when e.changes->>'currentAvailability'='reported_available'
        and (e.provenance->>'validUntil' is null
          or (e.provenance->>'validUntil')::timestamptz>clock_timestamp())
        and e.occurred_at>clock_timestamp()-interval '7 days' then 'reported_unverified'
      when e.changes->>'currentAvailability' is not null
        or (e.provenance->>'validUntil' is not null
          and (e.provenance->>'validUntil')::timestamptz<=clock_timestamp()) then 'outdated'
      else 'not_applicable' end;

    insert into cribwise_monitoring.alerts(subscription_id,account_id,event_id,change_status)
      values(s.id,s.account_id,e.id,current_status)
      on conflict(subscription_id,event_id) do nothing;
    if found then affected:=affected+1; end if;
  end loop;

  if e.property_id is not null then
    update kw_community.property_graph_projections set invalidated_at=clock_timestamp()
      where property_id=e.property_id and invalidated_at is null;
    update public.cribwise_derived_intelligence set invalidated_at=clock_timestamp()
      where property_id=e.property_id and invalidated_at is null;
    update cribwise_monitoring.dependencies set status='invalidated',invalidated_by=e.id,
      invalidated_at=clock_timestamp(),updated_at=clock_timestamp()
      where property_id=e.property_id and status='active' and e.category=any(event_categories);
    get diagnostics invalidated=row_count;
    select scope_id into scope from public.cribwise_properties where id=e.property_id;
    if scope is not null and e.category in ('listing','property','evidence','financial','community','location') then
      perform cribwise_jobs.enqueue('invalidate_insights',scope,e.property_id,e.id,'kw1606.1',null,50,
        clock_timestamp(),5,15);
      perform cribwise_jobs.enqueue('recalculate_derived_intelligence',scope,e.property_id,e.id,'kw1606.1',null,50,
        clock_timestamp(),5,15);
    end if;
  end if;

  update cribwise_monitoring.events set processing_status='processed',processed_at=clock_timestamp()
    where id=e.id;
  return jsonb_build_object('status','processed','alerts',affected,'invalidated',invalidated);
end $$;
revoke all on function cribwise_monitoring.process_event(uuid) from public,anon,authenticated,service_role;

create function cribwise_monitoring.failed_jobs(p_limit integer default 50)
returns table(id uuid,event_id uuid,category text,subject_id text,attempts integer,
  failure_code text,updated_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
  if p_limit is null or p_limit not between 1 and 100 then raise exception 'Invalid batch size'; end if;
  return query
    select q.id,q.event_id,e.category,e.subject_id,q.attempts,q.failure_code,q.updated_at
    from cribwise_jobs.queue q
    join cribwise_monitoring.events e on e.id=q.event_id
    where q.job_type='process_intelligence_event' and q.status='failed'
    order by q.updated_at,q.id limit p_limit;
end $$;
revoke all on function cribwise_monitoring.failed_jobs(integer) from public,anon,authenticated,service_role;

create function cribwise_monitoring.create_subscription(
  p_target_type text,p_property_id uuid default null,p_comparison_id text default null,
  p_group_id uuid default null,p_search jsonb default null,
  p_expires_at timestamptz default (clock_timestamp()+interval '90 days')
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  who uuid:=(select auth.uid());
  result uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_expires_at is null or p_expires_at<=clock_timestamp()
    or p_expires_at>clock_timestamp()+interval '365 days' then raise exception 'Invalid expiry'; end if;
  if p_target_type='property' then
    if p_property_id is null or p_comparison_id is not null or p_group_id is not null or p_search is not null
      or not cribwise_monitoring.can_view_property(p_property_id,who) then
      raise exception 'Subscription target unavailable'; end if;
  elsif p_target_type='comparison' then
    if p_property_id is not null or p_search is not null or p_comparison_id is null
      or length(btrim(p_comparison_id)) not between 1 and 200 then
      raise exception 'Subscription target unavailable'; end if;
    if p_group_id is null then
      if not exists(select from public.cribwise_library
        where user_id=who and kind='comparison' and item_id=p_comparison_id) then
        raise exception 'Subscription target unavailable'; end if;
    elsif not exists(select from public.cribwise_group_comparisons c
      join public.cribwise_group_members m on m.group_id=c.group_id and m.user_id=who
      where c.id::text=p_comparison_id and c.group_id=p_group_id) then
      raise exception 'Subscription target unavailable'; end if;
  elsif p_target_type='search' then
    if p_property_id is not null or p_comparison_id is not null or p_group_id is not null
      or p_search is null or jsonb_typeof(p_search)<>'object'
      or pg_column_size(p_search)>2048
      or p_search - array['area','minRentMinor','maxRentMinor','currency','period','beds','source','locationId']<>'{}'::jsonb
      or not (p_search ?| array['area','minRentMinor','maxRentMinor','beds','locationId'])
      then raise exception 'Invalid search subscription'; end if;
    if p_search ? 'locationId' and not exists(
      select from kw_location.location_records where id=(p_search->>'locationId')::uuid and retired_at is null
    ) then raise exception 'Search location unavailable'; end if;
  else raise exception 'Invalid subscription target'; end if;
  insert into cribwise_monitoring.subscriptions(account_id,target_type,property_id,comparison_id,group_id,search_filter,expires_at)
  values(who,p_target_type,p_property_id,p_comparison_id,p_group_id,p_search,p_expires_at)
  returning id into result;
  return result;
end $$;
revoke all on function cribwise_monitoring.create_subscription(text,uuid,text,uuid,jsonb,timestamptz)
  from public,anon,authenticated,service_role;

create function cribwise_monitoring.set_subscription_status(p_id uuid,p_status text)
returns void language plpgsql security definer set search_path='' as $$
declare
  who uuid:=(select auth.uid());
  s cribwise_monitoring.subscriptions;
begin
  if who is null or p_status not in ('active','paused') then raise exception 'Invalid subscription update'; end if;
  select * into s from cribwise_monitoring.subscriptions
    where id=p_id and account_id=who for update;
  if not found then raise exception 'Subscription unavailable'; end if;
  if p_status='active' and s.expires_at<=clock_timestamp() then raise exception 'Subscription expired'; end if;
  if p_status='active' and s.target_type='property'
    and not cribwise_monitoring.can_view_property(s.property_id,who) then
    raise exception 'Subscription target unavailable'; end if;
  if p_status='active' and s.target_type='comparison' and s.group_id is null
    and not exists(select from public.cribwise_library
      where user_id=who and kind='comparison' and item_id=s.comparison_id) then
    raise exception 'Subscription target unavailable'; end if;
  if p_status='active' and s.target_type='comparison' and s.group_id is not null
    and not exists(select from public.cribwise_group_members
      where group_id=s.group_id and user_id=who) then
    raise exception 'Subscription target unavailable'; end if;
  update cribwise_monitoring.subscriptions set status=p_status,updated_at=clock_timestamp()
    where id=s.id;
end $$;
revoke all on function cribwise_monitoring.set_subscription_status(uuid,text) from public,anon,authenticated,service_role;

create function cribwise_monitoring.delete_subscription(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  delete from cribwise_monitoring.subscriptions where id=p_id and account_id=auth.uid();
  if not found then raise exception 'Subscription unavailable'; end if;
end $$;
revoke all on function cribwise_monitoring.delete_subscription(uuid) from public,anon,authenticated,service_role;

create function cribwise_monitoring.list_subscriptions()
returns table(id uuid,target_type text,property_id uuid,comparison_id text,group_id uuid,
  search_filter jsonb,status text,created_at timestamptz,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
  select s.id,s.target_type,s.property_id,s.comparison_id,s.group_id,s.search_filter,s.status,s.created_at,s.expires_at
  from cribwise_monitoring.subscriptions s
  where s.account_id=auth.uid()
    and (s.target_type<>'property' or cribwise_monitoring.can_view_property(s.property_id,auth.uid()))
    and (s.target_type<>'comparison' or s.group_id is null or exists(
      select from public.cribwise_group_members m where m.group_id=s.group_id and m.user_id=auth.uid()))
$$;
revoke all on function cribwise_monitoring.list_subscriptions() from public,anon,authenticated,service_role;

create function cribwise_monitoring.list_alerts(p_limit integer default 50)
returns table(id uuid,subscription_id uuid,category text,subject_type text,subject_id text,property_id uuid,
  changed_fields text[],occurred_at timestamptz,provenance jsonb,changes jsonb,
  change_status text,created_at timestamptz,read_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or p_limit is null or p_limit not between 1 and 100
    then raise exception 'Invalid alert query'; end if;
  return query
    select a.id,a.subscription_id,e.category,e.subject_type,e.subject_id,e.property_id,
      e.changed_fields,e.occurred_at,e.provenance,e.changes,a.change_status,a.created_at,a.read_at
    from cribwise_monitoring.alerts a
    join cribwise_monitoring.events e on e.id=a.event_id
    join cribwise_monitoring.subscriptions s on s.id=a.subscription_id
    where a.account_id=auth.uid()
      and (e.property_id is null or cribwise_monitoring.can_view_property(e.property_id,auth.uid()))
      and (e.group_id is null or exists(
        select from public.cribwise_group_members m where m.group_id=e.group_id and m.user_id=auth.uid()))
    order by a.created_at desc,a.id limit p_limit;
end $$;
revoke all on function cribwise_monitoring.list_alerts(integer) from public,anon,authenticated,service_role;

create function cribwise_monitoring.mark_alert_read(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  update cribwise_monitoring.alerts a set read_at=coalesce(a.read_at,clock_timestamp())
    from cribwise_monitoring.events e
    where a.id=p_id and a.account_id=auth.uid() and e.id=a.event_id
      and (e.property_id is null or cribwise_monitoring.can_view_property(e.property_id,auth.uid()))
      and (e.group_id is null or exists(
        select from public.cribwise_group_members m where m.group_id=e.group_id and m.user_id=auth.uid()));
  if not found then raise exception 'Alert unavailable'; end if;
end $$;
revoke all on function cribwise_monitoring.mark_alert_read(uuid) from public,anon,authenticated,service_role;

create function private.publish_proactive_change(
  p_category text,p_subject_type text,p_subject_id text,p_owner uuid,p_group uuid,p_property uuid,
  p_previous text,p_current text,p_fields text[],p_provenance jsonb,p_changes jsonb
) returns uuid language sql security definer set search_path='' as $$
  select cribwise_monitoring.publish_event(jsonb_build_object(
    'version','kw1601.1','idempotencyKey',gen_random_uuid(),
    'category',p_category,'subjectType',p_subject_type,'subjectId',p_subject_id,
    'ownerId',p_owner,'groupId',p_group,'propertyId',p_property,
    'previousVersion',p_previous,'currentVersion',p_current,'changedFields',to_jsonb(p_fields),
    'occurredAt',clock_timestamp(),'provenance',p_provenance,'changes',p_changes))
$$;
revoke all on function private.publish_proactive_change(text,text,text,uuid,uuid,uuid,text,text,text[],jsonb,jsonb)
  from public,anon,authenticated,service_role;

create function private.capture_property_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare scope_owner uuid; group_owner uuid; audience text; fields text[]; changes jsonb;
begin
  select s.owner_id,s.group_id,s.visibility into scope_owner,group_owner,audience
    from public.cribwise_property_scopes s where s.id=new.scope_id;
  if tg_op='INSERT' then
    fields:=array['property_created','property_level'];
    changes:=jsonb_build_object('propertyLevel',new.level,'attribute',new.physical_type,'status','active');
  else
    fields:=array_remove(array[
      case when old.level is distinct from new.level then 'property_level' end,
      case when old.physical_type is distinct from new.physical_type then 'physical_type' end,
      case when old.occupancy is distinct from new.occupancy then 'occupancy' end,
      case when old.retired_at is distinct from new.retired_at then 'retirement_status' end
    ],null);
    if cardinality(fields)=0 then return new; end if;
    changes:=jsonb_build_object('propertyLevel',new.level,'attribute',new.physical_type,
      'status',case when new.retired_at is null then 'active' else 'retired' end);
  end if;
  perform private.publish_proactive_change('property','property',new.id::text,scope_owner,group_owner,new.id,
    case when tg_op='INSERT' then null else md5(to_jsonb(old)::text) end,
    md5(to_jsonb(new)::text),fields,
    jsonb_build_object('sourceType','unknown','sourceId',null,'sourceRevision',null,
      'verification','unknown','observedAt',null,'validUntil',null),changes);
  return new;
end $$;
revoke all on function private.capture_property_change() from public,anon,authenticated,service_role;
create trigger proactive_property_change after insert or update on public.cribwise_properties
  for each row execute function private.capture_property_change();

create function private.capture_evidence_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare scope_owner uuid; group_owner uuid; fields text[]; old_json jsonb;
begin
  select s.owner_id,s.group_id into scope_owner,group_owner from public.cribwise_property_scopes s
    where s.id=new.scope_id;
  old_json:=case when tg_op='INSERT' then '{}'::jsonb else to_jsonb(old) end;
  fields:=array_remove(array[
    case when tg_op='INSERT' or old.verification is distinct from new.verification then 'verification' end,
    case when tg_op='INSERT' or old.normalised is distinct from new.normalised then 'claim_value' end,
    case when tg_op='INSERT' or old.valid_until is distinct from new.valid_until then 'validity_period' end,
    case when tg_op='INSERT' or old.target_match is distinct from new.target_match then 'target_match' end,
    case when tg_op='INSERT' then 'evidence_revision' end
  ],null);
  if cardinality(fields)=0 then return new; end if;
  perform private.publish_proactive_change('evidence','evidence',new.id::text,scope_owner,group_owner,
    new.property_id,case when tg_op='INSERT' then null else old.revision::text end,new.revision::text,
    fields,jsonb_build_object('sourceType','unknown','sourceId',new.source_id,
      'sourceRevision',new.processing_version,'verification',new.verification,
      'observedAt',new.observed_at,'validUntil',new.valid_until),
    jsonb_build_object('claimKey',new.claim_key,'verification',new.verification,
      'observedAt',new.observed_at,'validUntil',new.valid_until,
      'previousRevision',case when tg_op='INSERT' then null else old.revision end,
      'currentRevision',new.revision,'status',new.target_match));
  return new;
end $$;
revoke all on function private.capture_evidence_change() from public,anon,authenticated,service_role;
create trigger proactive_evidence_change after insert or update on public.cribwise_evidence_records
  for each row execute function private.capture_evidence_change();

create function private.capture_offer_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare scope_owner uuid; group_owner uuid; fields text[]; status_now text; status_before text;
  previous_amount bigint; current_amount bigint;
begin
  select s.owner_id,s.group_id into scope_owner,group_owner
    from public.cribwise_property_scopes s where s.id=new.scope_id;
  if tg_op='INSERT' then
    fields:=array['price','availability'];
  else
    fields:=array_remove(array[
      case when row(old.price_status,old.amount_minor,old.currency,old.period,old.bills)
        is distinct from row(new.price_status,new.amount_minor,new.currency,new.period,new.bills) then 'price' end,
      case when row(old.valid_until,old.source) is distinct from row(new.valid_until,new.source) then 'availability' end
    ],null);
    if cardinality(fields)=0 then return new; end if;
  end if;
  previous_amount:=case when tg_op='INSERT' then null else old.amount_minor end;
  current_amount:=new.amount_minor;
  status_now:=case
    when new.price_status<>'known' then 'unknown'
    when new.source='confirmed' and new.valid_until>clock_timestamp() then 'confirmed_available'
    when new.source='advertised' and (new.valid_until is null or new.valid_until>clock_timestamp())
      then 'reported_available'
    else 'outdated' end;
  status_before:=case
    when tg_op='INSERT' then null
    when old.price_status<>'known' then 'unknown'
    when old.source='confirmed' and old.valid_until>clock_timestamp() then 'confirmed_available'
    when old.source='advertised' and (old.valid_until is null or old.valid_until>clock_timestamp())
      then 'reported_available'
    else 'outdated' end;
  perform private.publish_proactive_change('listing','listing',coalesce(new.listing_id,new.id)::text,
    scope_owner,group_owner,new.property_id,
    case when tg_op='INSERT' then null else md5(to_jsonb(old)::text) end,md5(to_jsonb(new)::text),
    fields,jsonb_build_object('sourceType','listing','sourceId',coalesce(new.listing_id,new.id),
      'sourceRevision',md5(to_jsonb(new)::text),'verification',case when new.source='confirmed' then 'confirmed' else 'unverified' end,
      'observedAt',new.created_at,'validUntil',new.valid_until),
    jsonb_build_object('previousAmountMinor',previous_amount,'currentAmountMinor',current_amount,
      'currency',new.currency,'period',new.period,'previousAvailability',status_before,
      'currentAvailability',status_now,'validUntil',new.valid_until,'source',new.source));
  if tg_op='INSERT' or row(old.price_status,old.amount_minor,old.currency,old.period,old.bills)
    is distinct from row(new.price_status,new.amount_minor,new.currency,new.period,new.bills) then
    perform private.publish_proactive_change('financial','financial',new.id::text,scope_owner,group_owner,
      new.property_id,case when tg_op='INSERT' then null else md5(to_jsonb(old)::text) end,
      md5(to_jsonb(new)::text),array['price','bills'],jsonb_build_object(
        'sourceType','listing','sourceId',coalesce(new.listing_id,new.id),
        'sourceRevision',md5(to_jsonb(new)::text),'verification',
          case when new.source='confirmed' then 'confirmed' else 'unverified' end,
        'observedAt',new.created_at,'validUntil',new.valid_until),
      jsonb_build_object('previousAmountMinor',previous_amount,'currentAmountMinor',current_amount,
        'currency',new.currency,'period',new.period,'source',new.source));
  end if;
  return new;
end $$;
revoke all on function private.capture_offer_change() from public,anon,authenticated,service_role;
create trigger proactive_offer_change after insert or update on public.cribwise_rental_offers
  for each row execute function private.capture_offer_change();

create function private.capture_listing_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare fields text[]; previous_amount bigint;
begin
  if tg_op='INSERT' then
    if not new.published then return new; end if;
    fields:=array['listing_created','price','availability'];
  else
    fields:=array_remove(array[
      case when old.published is distinct from new.published then 'availability' end,
      case when old.rent is distinct from new.rent then 'price' end,
      case when old.area is distinct from new.area then 'area' end,
      case when old.beds is distinct from new.beds then 'bedrooms' end,
      case when old.source is distinct from new.source then 'source' end
    ],null);
    if cardinality(fields)=0 then return new; end if;
    if not old.published and not new.published then return new; end if;
  end if;
  previous_amount:=case when tg_op='INSERT' then null else round(old.rent*100)::bigint end;
  perform private.publish_proactive_change('listing','listing',new.id::text,null,null,null,
    case when tg_op='INSERT' then null else md5(to_jsonb(old)::text) end,md5(to_jsonb(new)::text),
    fields,jsonb_build_object('sourceType','listing','sourceId',new.id,
      'sourceRevision',md5(to_jsonb(new)::text),'verification','unverified',
      'observedAt',clock_timestamp(),'validUntil',null),
    jsonb_build_object('previousAmountMinor',previous_amount,'currentAmountMinor',round(new.rent*100)::bigint,
      'currency','GBP','period','week','area',new.area,'beds',new.beds,'source',new.source,
      'published',new.published,'previousAvailability',case when tg_op='INSERT' then null
        when old.published then 'reported_available' else 'outdated' end,
      'currentAvailability',case when new.published then 'reported_available' else 'outdated' end));
  return new;
end $$;
revoke all on function private.capture_listing_change() from public,anon,authenticated,service_role;
create trigger proactive_listing_change after insert or update on public.cribwise_listings
  for each row execute function private.capture_listing_change();

create function private.capture_community_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare scope_owner uuid; group_owner uuid; property_scope uuid;
begin
  if tg_op='UPDATE' and old.status is not distinct from new.status
    and old.observed_until is not distinct from new.observed_until then return new; end if;
  select p.scope_id,s.owner_id,s.group_id into property_scope,scope_owner,group_owner
    from public.cribwise_properties p join public.cribwise_property_scopes s on s.id=p.scope_id
    where p.id=new.property_id;
  perform private.publish_proactive_change('community','community',new.id::text,scope_owner,group_owner,
    new.property_id,case when tg_op='INSERT' then null else old.processing_version end,
    new.processing_version,array['publication_status','observation_validity'],
    jsonb_build_object('sourceType','community','sourceId',new.candidate_id,
      'sourceRevision',new.processing_version,
      'verification',case when new.status='published' then 'corroborated' else 'withdrawn' end,
      'observedAt',new.observed_from,'validUntil',new.observed_until),
    jsonb_build_object('status',new.status,'attribute',new.attribute_id,
      'observedAt',new.observed_from,'observedUntil',new.observed_until));
  return new;
end $$;
revoke all on function private.capture_community_change() from public,anon,authenticated,service_role;
create trigger proactive_community_change after insert or update on kw_community.passport_enrichment
  for each row execute function private.capture_community_change();

create function private.capture_location_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare fields text[];
begin
  if tg_op='INSERT' then fields:=array['location_created','location_validity'];
  else
    fields:=array_remove(array[
      case when old.canonical_key is distinct from new.canonical_key then 'canonical_key' end,
      case when old.confidence is distinct from new.confidence then 'confidence' end,
      case when row(old.valid_from,old.valid_until,old.retired_at) is distinct from
        row(new.valid_from,new.valid_until,new.retired_at) then 'validity_period' end
    ],null);
    if cardinality(fields)=0 then return new; end if;
  end if;
  perform private.publish_proactive_change('location','location',new.id::text,null,null,null,
    case when tg_op='INSERT' then null else md5(to_jsonb(old)::text) end,md5(to_jsonb(new)::text),
    fields,jsonb_build_object('sourceType','provider','sourceId',null,
      'sourceRevision',new.source,'verification',case when new.confidence>=90 then 'corroborated' else 'unverified' end,
      'observedAt',new.valid_from,'validUntil',new.valid_until),
    jsonb_build_object('kind',new.kind,'canonicalKey',new.canonical_key,
      'confidence',new.confidence,'validUntil',new.valid_until,
      'status',case when new.retired_at is null and (new.valid_until is null or new.valid_until>clock_timestamp())
        then 'current' else 'outdated' end));
  return new;
end $$;
revoke all on function private.capture_location_change() from public,anon,authenticated,service_role;
create trigger proactive_location_change after insert or update on kw_location.location_records
  for each row execute function private.capture_location_change();

create function private.capture_preference_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare fields text[];
begin
  if tg_op='INSERT' then fields:=array['profile_created','preference_configuration'];
  else
    fields:=array_remove(array[
      case when old.weekly_budget is distinct from new.weekly_budget then 'weekly_budget' end,
      case when old.preferred_areas is distinct from new.preferred_areas then 'preferred_areas' end,
      case when old.hard_constraints is distinct from new.hard_constraints then 'hard_constraints' end,
      case when old.weighted_preferences is distinct from new.weighted_preferences then 'weighted_preferences' end,
      case when old.destination_preferences is distinct from new.destination_preferences then 'destination_preferences' end,
      case when old.financial_preferences is distinct from new.financial_preferences then 'financial_preferences' end,
      case when old.recommendations_enabled is distinct from new.recommendations_enabled then 'recommendations_enabled' end
    ],null);
    if cardinality(fields)=0 then return new; end if;
  end if;
  perform private.publish_proactive_change('preference','preference',new.id::text,new.account_id,null,null,
    case when tg_op='INSERT' then null else old.version::text end,new.version::text,fields,
    jsonb_build_object('sourceType','user_reported','sourceId',null,'sourceRevision',new.version::text,
      'verification','confirmed','observedAt',clock_timestamp(),'validUntil',null),
    jsonb_build_object('status','updated','attribute','preference_configuration'));
  return new;
end $$;
revoke all on function private.capture_preference_change() from public,anon,authenticated,service_role;
create trigger proactive_preference_change after insert or update on public.cribwise_housing_profiles
  for each row execute function private.capture_preference_change();

create function private.capture_personal_comparison_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.publish_proactive_change('comparison','comparison',new.item_id,new.user_id,null,null,
    case when tg_op='INSERT' then null else old.updated_at::text end,new.updated_at::text,
    array['comparison_configuration'],jsonb_build_object('sourceType','user_reported','sourceId',null,
      'sourceRevision',new.updated_at::text,'verification','confirmed','observedAt',new.updated_at,'validUntil',null),
    jsonb_build_object('status','updated','attribute','comparison_configuration'));
  return new;
end $$;
revoke all on function private.capture_personal_comparison_change() from public,anon,authenticated,service_role;
create trigger proactive_personal_comparison_change after insert or update on public.cribwise_library
  for each row when(new.kind='comparison')
  execute function private.capture_personal_comparison_change();

create function private.capture_group_comparison_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.publish_proactive_change('comparison','comparison',new.id::text,null,new.group_id,null,
    case when tg_op='INSERT' then null else old.created_at::text end,new.created_at::text,
    array['comparison_configuration'],jsonb_build_object('sourceType','user_reported','sourceId',null,
      'sourceRevision',new.created_at::text,'verification','confirmed','observedAt',clock_timestamp(),'validUntil',null),
    jsonb_build_object('status','updated','attribute','comparison_configuration'));
  return new;
end $$;
revoke all on function private.capture_group_comparison_change() from public,anon,authenticated,service_role;
create trigger proactive_group_comparison_change after insert or update on public.cribwise_group_comparisons
  for each row execute function private.capture_group_comparison_change();

create function public.create_cribwise_monitor_subscription(
  p_target_type text,p_property_id uuid default null,p_comparison_id text default null,
  p_group_id uuid default null,p_search jsonb default null,
  p_expires_at timestamptz default (clock_timestamp()+interval '90 days')
) returns uuid language sql security definer set search_path='' as $$
  select cribwise_monitoring.create_subscription(
    p_target_type,p_property_id,p_comparison_id,p_group_id,p_search,p_expires_at)
$$;
create function public.set_cribwise_monitor_subscription(p_id uuid,p_status text)
returns void language sql security definer set search_path='' as $$
  select cribwise_monitoring.set_subscription_status(p_id,p_status)
$$;
create function public.delete_cribwise_monitor_subscription(p_id uuid)
returns void language sql security definer set search_path='' as $$
  select cribwise_monitoring.delete_subscription(p_id)
$$;
create function public.list_cribwise_monitor_subscriptions()
returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at desc,s.id),'[]'::jsonb)
  from cribwise_monitoring.list_subscriptions() s
$$;
create function public.list_cribwise_monitor_alerts(p_limit integer default 50)
returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc,a.id),'[]'::jsonb)
  from cribwise_monitoring.list_alerts(p_limit) a
$$;
create function public.mark_cribwise_monitor_alert_read(p_id uuid)
returns void language sql security definer set search_path='' as $$
  select cribwise_monitoring.mark_alert_read(p_id)
$$;
revoke all on function public.create_cribwise_monitor_subscription(text,uuid,text,uuid,jsonb,timestamptz),
  public.set_cribwise_monitor_subscription(uuid,text),
  public.delete_cribwise_monitor_subscription(uuid),
  public.list_cribwise_monitor_subscriptions(),
  public.list_cribwise_monitor_alerts(integer),
  public.mark_cribwise_monitor_alert_read(uuid) from public,anon;
grant execute on function public.create_cribwise_monitor_subscription(text,uuid,text,uuid,jsonb,timestamptz),
  public.set_cribwise_monitor_subscription(uuid,text),
  public.delete_cribwise_monitor_subscription(uuid),
  public.list_cribwise_monitor_subscriptions(),
  public.list_cribwise_monitor_alerts(integer),
  public.mark_cribwise_monitor_alert_read(uuid) to authenticated;

commit;
