begin;

-- KW-907: attribute-level freshness and temporal refresh infrastructure.
create table kw_community.temporal_policies (
  taxonomy_version text not null references kw_community.taxonomy_versions(version) on delete cascade,
  attribute_id text not null,
  freshness_days integer not null check(freshness_days between 1 and 36500),
  refresh_days integer not null check(refresh_days between 1 and 36500),
  allow_history boolean not null default true,
  availability_only boolean not null default false,
  effective_from_required boolean not null default false,
  policy_version text not null check(policy_version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  primary key(taxonomy_version,attribute_id,policy_version),
  foreign key(taxonomy_version,attribute_id)
    references kw_community.taxonomy_attributes(taxonomy_version,attribute_id) on delete cascade
);
create table kw_community.temporal_observation_state (
  candidate_id uuid primary key references kw_community.extraction_candidates on delete cascade,
  submitted_at timestamptz not null,
  observed_at timestamptz,
  processed_at timestamptz,
  effective_from timestamptz,
  effective_until timestamptz,
  review_at timestamptz,
  superseded_by uuid references kw_community.extraction_candidates(id) on delete set null,
  temporal_status text not null default 'current'
    check(temporal_status in ('future','current','stale','expired','superseded','withdrawn','historical')),
  policy_version text,
  updated_at timestamptz not null default clock_timestamp(),
  check(effective_from is null or effective_until is null or effective_from<effective_until),
  check(observed_at is null or observed_at<=clock_timestamp())
);
create table kw_community.temporal_refresh_jobs (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references kw_community.extraction_candidates on delete cascade,
  job_type text not null check(job_type in (
    'refresh_expiring_observation','refresh_superseded_observation','recalculate_temporal_insight')),
  due_at timestamptz not null,
  status text not null default 'queued'
    check(status in ('queued','running','succeeded','retry','failed','cancelled')),
  attempts integer not null default 0 check(attempts between 0 and 8),
  lease_token uuid,
  lease_until timestamptz,
  processing_version text not null default 'kw907.1',
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  unique(candidate_id,job_type,processing_version),
  check((status='running')=(lease_token is not null) and (lease_token is null)=(lease_until is null))
);
create index temporal_state_status on kw_community.temporal_observation_state(temporal_status,effective_until);
create index temporal_refresh_due on kw_community.temporal_refresh_jobs(status,due_at);
revoke all on kw_community.temporal_policies,kw_community.temporal_observation_state,
  kw_community.temporal_refresh_jobs from public,anon,authenticated;
alter table kw_community.temporal_policies enable row level security;
alter table kw_community.temporal_observation_state enable row level security;
alter table kw_community.temporal_refresh_jobs enable row level security;

insert into kw_community.temporal_policies(
  taxonomy_version,attribute_id,freshness_days,refresh_days,
  allow_history,availability_only,effective_from_required,policy_version)
select a.taxonomy_version,a.attribute_id,
  coalesce(a.freshness_days,365),greatest(1,coalesce(a.freshness_days,365)/3),
  true,
  a.attribute_id='listing_accuracy',
  a.attribute_id in ('rent','deposit','listing_accuracy'),
  'kw907.1'
from kw_community.taxonomy_attributes a;

create function kw_community.apply_temporal_state(p_candidate uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  c kw_community.extraction_candidates;
  tc kw_community.taxonomy_classifications;
  resolution kw_community.entity_resolution_jobs;
  policy kw_community.temporal_policies;
  effective_from timestamptz;
  effective_until timestamptz;
  review_at timestamptz;
  status text;
  refresh uuid;
begin
  select * into c from kw_community.extraction_candidates where id=p_candidate;
  if not found then raise exception 'Candidate unavailable'; end if;
  select * into tc from kw_community.taxonomy_classifications
    where candidate_id=p_candidate order by classified_at desc limit 1;
  select * into policy from kw_community.temporal_policies
    where taxonomy_version=coalesce(tc.taxonomy_version,'kw903.1')
      and attribute_id=tc.attribute_id and policy_version='kw907.1';
  effective_from:=c.period_from;
  effective_until:=coalesce(c.period_to,
    case when policy.freshness_days is not null
      then coalesce(c.period_from,c.created_at)+make_interval(days=>policy.freshness_days)
      else null end);
  if effective_from is null then status:='historical';
  elsif effective_from>clock_timestamp() then status:='future';
  elsif effective_until is not null and effective_until<=clock_timestamp() then
    status:=case when policy.availability_only then 'expired' else 'stale' end;
  elsif effective_until is not null and effective_until<=clock_timestamp()+interval '30 days'
    then status:='stale';
  else status:='current'; end if;
  review_at:=coalesce(effective_until,coalesce(c.period_from,c.created_at)+interval '365 days');
  insert into kw_community.temporal_observation_state(
    candidate_id,submitted_at,observed_at,processed_at,effective_from,effective_until,
    review_at,temporal_status,policy_version)
    values(p_candidate,c.created_at,c.period_from,clock_timestamp(),effective_from,effective_until,
      review_at,status,coalesce(policy.policy_version,'kw907.1'))
  on conflict(candidate_id) do update set
    submitted_at=excluded.submitted_at,observed_at=excluded.observed_at,
    processed_at=excluded.processed_at,effective_from=excluded.effective_from,
    effective_until=excluded.effective_until,review_at=excluded.review_at,
    temporal_status=excluded.temporal_status,policy_version=excluded.policy_version,
    updated_at=clock_timestamp();
  if effective_until is not null then
    insert into kw_community.temporal_refresh_jobs(
      candidate_id,job_type,due_at,processing_version)
      values(p_candidate,'refresh_expiring_observation',
        least(review_at,clock_timestamp()+make_interval(days=>coalesce(policy.refresh_days,30))),
        'kw907.1')
      on conflict(candidate_id,job_type,processing_version) do update set
        due_at=excluded.due_at,status='queued',completed_at=null;
  end if;
  return p_candidate;
end $$;
revoke all on function kw_community.apply_temporal_state(uuid) from public,anon,authenticated;

create function kw_community.claim_temporal_refresh(p_limit integer)
returns table(id uuid,candidate_id uuid,job_type text,due_at timestamptz,lease_token uuid)
language plpgsql security definer set search_path='' as $$
begin
  if p_limit is null or p_limit not between 1 and 4 then raise exception 'Invalid refresh claim'; end if;
  return query
  with due as (
    select r.id from kw_community.temporal_refresh_jobs r
    where r.status in ('queued','retry') and r.due_at<=statement_timestamp()
    order by r.due_at,r.id limit p_limit for update skip locked
  )
  update kw_community.temporal_refresh_jobs r set status='running',
    attempts=r.attempts+1,lease_token=gen_random_uuid(),
    lease_until=clock_timestamp()+interval '30 seconds'
  from due where r.id=due.id
  returning r.id,r.candidate_id,r.job_type,r.due_at,r.lease_token;
end $$;
revoke all on function kw_community.claim_temporal_refresh(integer) from public,anon,authenticated;

create function kw_community.settle_temporal_refresh(p_id uuid,p_token uuid,p_outcome text)
returns text language plpgsql security definer set search_path='' as $$
declare r kw_community.temporal_refresh_jobs;
next_status text;
begin
  if p_outcome not in ('success','transient','permanent','timeout','lease_expired')
    then raise exception 'Invalid outcome'; end if;
  select * into r from kw_community.temporal_refresh_jobs
    where id=p_id and lease_token=p_token and status='running' for update;
  if not found then return 'lost'; end if;
  next_status:=case p_outcome
    when 'success' then 'succeeded'
    when 'permanent' then 'failed'
    else 'retry' end;
  update kw_community.temporal_refresh_jobs set status=next_status,
    lease_token=null,lease_until=null,
    due_at=case when next_status='retry'
      then clock_timestamp()+least(interval '300 seconds',
        make_interval(secs=>30*(1<<(r.attempts-1))))
      else due_at end,
    completed_at=case when next_status in ('succeeded','failed') then clock_timestamp() else null end
    where id=p_id;
  if p_outcome='success' then
    perform kw_community.apply_temporal_state(r.candidate_id);
  end if;
  return next_status;
end $$;
revoke all on function kw_community.settle_temporal_refresh(uuid,uuid,text) from public,anon,authenticated;

create function kw_community.apply_temporal_state_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform kw_community.apply_temporal_state(new.id);
  return new;
end $$;
revoke all on function kw_community.apply_temporal_state_trigger() from public,anon,authenticated;

create trigger apply_temporal_state after insert on kw_community.extraction_candidates
  for each row execute function kw_community.apply_temporal_state_trigger();

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v22;
alter function public.cribwise_community_read_v22(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v22;
alter function public.cribwise_community_write_v22(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); result jsonb;
begin
  if p_query->>'tab'='TemporalReview' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'candidateId',t.candidate_id,'submittedAt',t.submitted_at,'observedAt',t.observed_at,
      'processedAt',t.processed_at,'effectiveFrom',t.effective_from,'effectiveUntil',t.effective_until,
      'reviewAt',t.review_at,'supersededBy',t.superseded_by,'status',t.temporal_status,
      'policyVersion',t.policy_version) order by t.review_at,t.candidate_id),'[]')
      from kw_community.temporal_observation_state t
      where t.temporal_status in ('future','stale','expired','superseded','historical'));
  elsif p_query->>'tab'='TemporalRefresh' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',r.id,'candidateId',r.candidate_id,'jobType',r.job_type,'dueAt',r.due_at,
      'status',r.status,'attempts',r.attempts,'processingVersion',r.processing_version)
      order by r.due_at,r.id),'[]')
      from kw_community.temporal_refresh_jobs r
      where r.status in ('queued','retry','running','failed'));
  end if;
  result:=kw_community.cribwise_community_read_v22(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); eid uuid;
begin
  if p_action->>'op'='supersede_temporal' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:= (p_action->>'candidateId')::uuid;
    update kw_community.temporal_observation_state set
      superseded_by=(p_action->>'supersededBy')::uuid,
      temporal_status='superseded',updated_at=clock_timestamp()
      where candidate_id=eid;
    insert into kw_community.temporal_refresh_jobs(
      candidate_id,job_type,due_at,processing_version)
      values(eid,'refresh_superseded_observation',clock_timestamp(),'kw907.1')
      on conflict(candidate_id,job_type,processing_version) do update set
        due_at=clock_timestamp(),status='queued',completed_at=null;
    return eid;
  elsif p_action->>'op'='withdraw_temporal' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:= (p_action->>'candidateId')::uuid;
    update kw_community.temporal_observation_state set temporal_status='withdrawn',
      updated_at=clock_timestamp() where candidate_id=eid;
    update kw_community.temporal_refresh_jobs set status='cancelled',completed_at=clock_timestamp()
      where candidate_id=eid and status in ('queued','retry','running');
    return eid;
  end if;
  eid:=kw_community.cribwise_community_write_v22(p_action);
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
