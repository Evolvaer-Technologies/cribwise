begin;

-- Keep this schema outside the PostgREST exposed schemas.
create schema cribwise_jobs;
revoke all on schema cribwise_jobs from public, anon, authenticated, service_role;

-- Scope, property and observation must agree even when the enqueue caller is privileged.
create unique index cribwise_observation_job_target
  on public.cribwise_property_observations(scope_id,property_id,id);

create table cribwise_jobs.queue (
  id uuid primary key default gen_random_uuid(),
  job_type text not null check (job_type in (
    'resolve_property_identity','refresh_official_records','refresh_location',
    'process_community_observation','recalculate_derived_intelligence','invalidate_insights'
  )),
  scope_id uuid not null,
  property_id uuid not null,
  observation_id uuid,
  check ((job_type='process_community_observation') = (observation_id is not null)),
  foreign key(scope_id,property_id) references public.cribwise_properties(scope_id,id) on delete cascade,
  foreign key(scope_id,property_id,observation_id)
    references public.cribwise_property_observations(scope_id,property_id,id) on delete cascade,
  processing_version text not null check (processing_version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  idempotency_key uuid not null,
  unique(scope_id,job_type,processing_version,idempotency_key),
  priority integer not null check (priority between 0 and 100),
  status text not null default 'queued' check (status in ('queued','running','retry','succeeded','failed')),
  attempts integer not null default 0 check (attempts between 0 and max_attempts),
  max_attempts integer not null check (max_attempts between 1 and 8),
  backoff_seconds integer not null check (backoff_seconds between 1 and 300),
  scheduled_at timestamptz not null check (isfinite(scheduled_at)),
  lease_token uuid,
  lease_until timestamptz,
  failure_code text check (failure_code in ('timeout','transient','permanent','lease_expired')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((status='running')=(lease_token is not null) and (lease_token is null)=(lease_until is null))
);
alter table cribwise_jobs.queue enable row level security;
revoke all on cribwise_jobs.queue from public,anon,authenticated,service_role;
create index cribwise_job_due on cribwise_jobs.queue(priority desc,scheduled_at,id)
  where status in ('queued','retry');
create index cribwise_job_leases on cribwise_jobs.queue(lease_until) where status='running';
create index cribwise_job_target on cribwise_jobs.queue(scope_id,property_id,observation_id);

create function cribwise_jobs.enqueue(
  p_type text,p_scope uuid,p_property uuid,p_key uuid,p_version text,
  p_observation uuid default null,p_priority integer default 50,
  p_schedule timestamptz default now(),p_max integer default 4,p_backoff integer default 10
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  result uuid;
begin
  insert into cribwise_jobs.queue(job_type,scope_id,property_id,idempotency_key,processing_version,
    observation_id,priority,scheduled_at,max_attempts,backoff_seconds)
  values(p_type,p_scope,p_property,p_key,p_version,p_observation,p_priority,p_schedule,p_max,p_backoff)
  on conflict(scope_id,job_type,processing_version,idempotency_key) do nothing
  returning id into result;
  if result is null then
    select id into result from cribwise_jobs.queue
    where scope_id=p_scope and job_type=p_type and processing_version=p_version and idempotency_key=p_key
      and property_id=p_property and observation_id is not distinct from p_observation;
    if result is null then raise exception 'Job key conflict'; end if;
  end if;
  return result;
end;
$$;

-- Private state transition shared by workers and expired lease recovery.
create function cribwise_jobs.settle(p_id uuid,p_token uuid,p_outcome text)
returns text language plpgsql security definer set search_path='' as $$
declare
  job cribwise_jobs.queue;
  next_state text;
begin
  if p_outcome is null or p_outcome not in ('success','permanent','transient','timeout','lease_expired')
    then raise exception 'Invalid outcome'; end if;
  select * into job from cribwise_jobs.queue
    where id=p_id and lease_token=p_token and status='running' for update;
  if not found or (job.lease_until<=clock_timestamp())<>(p_outcome='lease_expired')
    then return 'lost'; end if;
  next_state:=case when p_outcome='success' then 'succeeded'
    when p_outcome='permanent' or job.attempts>=job.max_attempts then 'failed'
    else 'retry' end;
  update cribwise_jobs.queue set status=next_state, lease_token=null,lease_until=null,
    failure_code=nullif(p_outcome,'success'),updated_at=clock_timestamp(),
    scheduled_at=case when next_state='retry' then clock_timestamp() +
      make_interval(secs=>least(3600,job.backoff_seconds * (1 << (job.attempts-1))))
      else scheduled_at end
    where id=p_id;
  return next_state;
end;
$$;

create function cribwise_jobs.claim(p_types text[],p_limit integer)
returns table(id uuid,job_type text,scope_id uuid,property_id uuid,observation_id uuid,
 processing_version text,idempotency_key uuid,attempts integer,lease_token uuid,lease_until timestamptz)
language plpgsql security definer set search_path='' as $$
declare
  expired record;
  slots integer;
begin
  if current_setting('transaction_isolation')<>'read committed' or p_limit is null or p_limit not between 1 and 4
    or coalesce(cardinality(p_types),0) not between 1 and 6 then raise exception 'Invalid claim'; end if;
  -- Only admission is serialized. Run handlers after this transaction has committed.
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
  update cribwise_jobs.queue q set status='running', attempts=q.attempts+1,
    lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '30 seconds',
    updated_at=clock_timestamp()
  from due where q.id=due.id
  returning q.id,q.job_type,q.scope_id,q.property_id,q.observation_id,
    q.processing_version,q.idempotency_key,q.attempts,q.lease_token,q.lease_until;
end;
$$;

-- An operator grants USAGE and only the needed routines to a dedicated login.
revoke all on all functions in schema cribwise_jobs from public,anon,authenticated,service_role;
commit;
