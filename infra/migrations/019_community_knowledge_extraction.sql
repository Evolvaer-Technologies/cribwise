begin;

-- KW-901: durable, private community knowledge extraction.
create table kw_community.extraction_jobs (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references kw_community.entries on delete cascade,
  source_revision integer not null check(source_revision>0),
  source_hash text not null check(length(source_hash)=64),
  status text not null default 'queued'
    check(status in ('queued','running','retry','succeeded','failed','cancelled')),
  model_id text,
  prompt_version text not null default 'kw901.extract.v1',
  schema_version text not null default 'kw901.candidates.v1',
  candidates jsonb not null default '[]',
  error_code text,
  attempts integer not null default 0 check(attempts between 0 and 8),
  max_attempts integer not null default 4 check(max_attempts between 1 and 8),
  backoff_seconds integer not null default 10 check(backoff_seconds between 1 and 300),
  scheduled_at timestamptz not null default clock_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  queued_at timestamptz not null default clock_timestamp(),
  started_at timestamptz,
  completed_at timestamptz,
  unique(entry_id,source_revision,prompt_version,schema_version,source_hash),
  check((status='running')=(lease_token is not null) and (lease_token is null)=(lease_until is null)),
  check(jsonb_typeof(candidates)='array')
);
create table kw_community.extraction_candidates (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references kw_community.extraction_jobs on delete cascade,
  entry_id uuid not null references kw_community.entries on delete cascade,
  source_revision integer not null check(source_revision>0),
  subject text,
  attribute text,
  value jsonb,
  unit text,
  period_from timestamptz,
  period_to timestamptz,
  household_context jsonb,
  source_relationship text,
  statement_type text not null check(statement_type in ('objective','subjective','uncertain','conflicting')),
  uncertainty text,
  supporting_references jsonb not null default '[]',
  raw_text_reference text check(raw_text_reference is null or length(raw_text_reference)<=600),
  status text not null default 'candidate'
    check(status in ('candidate','reviewing','accepted','rejected','withdrawn')),
  created_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(supporting_references)='array')
);
create index extraction_job_due on kw_community.extraction_jobs(status,scheduled_at);
create index extraction_candidate_entry on kw_community.extraction_candidates(entry_id,status,created_at desc);
revoke all on kw_community.extraction_jobs,kw_community.extraction_candidates
  from public,anon,authenticated;
alter table kw_community.extraction_jobs enable row level security;
alter table kw_community.extraction_candidates enable row level security;

create function kw_community.queue_knowledge_extraction(p_entry uuid,p_account uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  entry kw_community.entries;
  permission boolean;
  existing uuid;
  hash text;
begin
  select * into entry from kw_community.entries where id=p_entry for update;
  if not found or entry.state='deleted' or entry.state='removed' then
    update kw_community.extraction_jobs set status='cancelled',completed_at=clock_timestamp()
      where entry_id=p_entry and status in ('queued','retry','running');
    return null;
  end if;
  permission:=exists(
    select from kw_community.processing_permissions
    where entry_id=p_entry and account=entry.author and intelligence_permission
      and withdrawn_at is null);
  if not permission then
    update kw_community.extraction_jobs set status='cancelled',completed_at=clock_timestamp()
      where entry_id=p_entry and status in ('queued','retry','running');
    return null;
  end if;
  hash:=md5(entry.body||':'||entry.revision::text||':'||entry.updated_at::text)||
    md5(entry.body||':'||entry.revision::text||':kw901:'||entry.updated_at::text);
  insert into kw_community.extraction_jobs(entry_id,source_revision,source_hash)
    values(p_entry,entry.revision,hash)
  on conflict(entry_id,source_revision,prompt_version,schema_version,source_hash) do nothing
  returning id into existing;
  if existing is null then
    select id into existing from kw_community.extraction_jobs
      where entry_id=p_entry and source_revision=entry.revision
        and prompt_version='kw901.extract.v1' and schema_version='kw901.candidates.v1'
        and source_hash=hash;
  end if;
  return existing;
end $$;
revoke all on function kw_community.queue_knowledge_extraction(uuid,uuid)
  from public,anon,authenticated;

create function kw_community.claim_extractions(p_limit integer)
returns table(id uuid,entry_id uuid,source_revision integer,source_hash text,
 prompt_version text,schema_version text,attempts integer,lease_token uuid,lease_until timestamptz)
language plpgsql security definer set search_path='' as $$
declare expired record;
begin
  if p_limit is null or p_limit not between 1 and 4 then raise exception 'Invalid claim'; end if;
  perform pg_advisory_xact_lock(901,1);
  for expired in select j.id,j.lease_token from kw_community.extraction_jobs j
    where j.status='running' and j.lease_until<=clock_timestamp()
    order by j.lease_until limit 4 for update skip locked
  loop
    update kw_community.extraction_jobs set status='retry',lease_token=null,lease_until=null,
      error_code='lease_expired',
      scheduled_at=clock_timestamp()+make_interval(secs=>least(300,backoff_seconds*(1<<(attempts-1))))
      where id=expired.id;
  end loop;
  return query
  with due as (
    select j.id from kw_community.extraction_jobs j
    where j.status in ('queued','retry') and j.scheduled_at<=statement_timestamp()
    order by j.scheduled_at,j.id limit p_limit for update skip locked
  )
  update kw_community.extraction_jobs j set status='running',attempts=j.attempts+1,
    started_at=clock_timestamp(),lease_token=gen_random_uuid(),
    lease_until=clock_timestamp()+interval '30 seconds'
  from due where j.id=due.id
  returning j.id,j.entry_id,j.source_revision,j.source_hash,j.prompt_version,j.schema_version,
    j.attempts,j.lease_token,j.lease_until;
end $$;
revoke all on function kw_community.claim_extractions(integer) from public,anon,authenticated;

create function kw_community.settle_extraction(p_id uuid,p_token uuid,p_outcome text,p_model text default null,p_candidates jsonb default null,p_error text default null)
returns text language plpgsql security definer set search_path='' as $$
declare job kw_community.extraction_jobs;
next_status text;
begin
  if p_outcome not in ('success','permanent','transient','timeout','lease_expired')
    then raise exception 'Invalid outcome'; end if;
  select * into job from kw_community.extraction_jobs
    where id=p_id and lease_token=p_token and status='running' for update;
  if not found or (job.lease_until<=clock_timestamp())<>(p_outcome='lease_expired')
    then return 'lost'; end if;
  if p_outcome='success' and (p_candidates is null or jsonb_typeof(p_candidates)<> 'array')
    then p_outcome:='permanent'; p_error:='invalid_model_output'; end if;
  next_status:=case p_outcome
    when 'success' then 'succeeded'
    when 'permanent' then 'failed'
    when 'lease_expired' then 'retry'
    else case when job.attempts>=job.max_attempts then 'failed' else 'retry' end end;
  update kw_community.extraction_jobs set status=next_status,
    model_id=coalesce(p_model,model_id),candidates=coalesce(p_candidates,candidates),
    error_code=case when p_outcome='success' then null else coalesce(p_error,p_outcome) end,
    lease_token=null,lease_until=null,completed_at=case when next_status in ('succeeded','failed','cancelled') then clock_timestamp() else null end,
    scheduled_at=case when next_status='retry' then clock_timestamp()+make_interval(secs=>least(300,backoff_seconds*(1<<(attempts-1))))
      else scheduled_at end
    where id=p_id;
  if p_outcome='success' then
    delete from kw_community.extraction_candidates where job_id=p_id;
    insert into kw_community.extraction_candidates(
      job_id,entry_id,source_revision,subject,attribute,value,unit,
      period_from,period_to,household_context,source_relationship,
      statement_type,uncertainty,supporting_references,raw_text_reference)
    select p_id,job.entry_id,job.source_revision,
      c->>'subject',c->>'attribute',c->'value',c->>'unit',
      nullif(c->>'periodFrom','')::timestamptz,nullif(c->>'periodTo','')::timestamptz,
      c->'householdContext',c->>'sourceRelationship',
      coalesce(c->>'statementType','uncertain'),c->>'uncertainty',
      coalesce(c->'supportingReferences','[]'),c->>'textReference'
    from jsonb_array_elements(p_candidates) c
    where coalesce(c->>'statementType','uncertain') in ('objective','subjective','uncertain','conflicting');
  end if;
  return next_status;
end $$;
revoke all on function kw_community.settle_extraction(uuid,uuid,text,text,jsonb,text)
  from public,anon,authenticated;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v18;
alter function public.cribwise_community_read_v18(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v18;
alter function public.cribwise_community_write_v18(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); result jsonb; eid uuid;
begin
  if p_query->>'tab'='ExtractionReview' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:= (p_query->>'entryId')::uuid;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'jobId',j.id,'sourceRevision',j.source_revision,'status',j.status,'modelId',j.model_id,
      'promptVersion',j.prompt_version,'schemaVersion',j.schema_version,
      'attempts',j.attempts,'errorCode',j.error_code,'candidates',j.candidates)
      order by j.queued_at desc),'[]')
      from kw_community.extraction_jobs j
      where (eid is null or j.entry_id=eid));
  end if;
  result:=kw_community.cribwise_community_read_v18(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare op text := p_action->>'op'; eid uuid;
begin
  eid:=kw_community.cribwise_community_write_v18(p_action);
  if op in ('create','edit','publish','structure','retag','approve','permission','withdraw_permission',
    'delete_permission','hide','restore','remove','moderate','delete') then
    perform kw_community.queue_knowledge_extraction(eid);
  end if;
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
