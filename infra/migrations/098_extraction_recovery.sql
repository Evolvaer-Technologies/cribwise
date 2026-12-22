begin;
-- Clean up retries left at the attempt ceiling by previous lease recovery.
update kw_community.extraction_jobs set status='failed',completed_at=clock_timestamp(),error_code='lease_expired'
 where status in ('queued','retry') and attempts>=max_attempts;
create or replace function kw_community.queue_knowledge_extraction(p_entry uuid,p_account uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  entry kw_community.entries;
  permission boolean;
  existing uuid;
  hash text;
begin
  select * into entry from kw_community.entries where id=p_entry for update;
  if not found then return null; end if;
  permission:=entry.state='published' and exists(
    select from kw_community.processing_permissions
    where entry_id=p_entry and account=entry.author and intelligence_permission
      and withdrawn_at is null);
  update kw_community.extraction_jobs set status='cancelled',completed_at=clock_timestamp(),
    lease_token=null,lease_until=null
    where entry_id=p_entry and status in ('queued','retry','running')
      and (not permission or source_revision<>entry.revision);
  if not permission then return null; end if;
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
  from public,anon,authenticated,service_role;

create or replace function kw_community.claim_extractions(p_limit integer)
returns table(id uuid,entry_id uuid,source_revision integer,source_hash text,
 prompt_version text,schema_version text,attempts integer,lease_token uuid,lease_until timestamptz)
language plpgsql security definer set search_path='' as $$
declare expired record; slots integer;
begin
  if p_limit is null or p_limit not between 1 and 4 or current_setting('transaction_isolation')<>'read committed'
    then raise exception 'Invalid claim'; end if;
  perform pg_advisory_xact_lock(901,1);
  for expired in select j.id,j.lease_token from kw_community.extraction_jobs j
    where j.status='running' and j.lease_until<=statement_timestamp()
    order by j.lease_until,j.id limit 4 for update skip locked
  loop
    perform kw_community.settle_extraction(expired.id,expired.lease_token,'lease_expired');
  end loop;
  select 4-count(*) into slots from kw_community.extraction_jobs j where j.status='running';
  if slots<=0 then return; end if;
  return query
  with due as (
    select j.id from kw_community.extraction_jobs j
      join kw_community.entries e on e.id=j.entry_id and e.state='published' and e.revision=j.source_revision
    where j.status in ('queued','retry') and j.scheduled_at<=statement_timestamp() and j.attempts<j.max_attempts
      and exists(select from kw_community.processing_permissions m where m.entry_id=e.id
        and m.account=e.author and m.intelligence_permission and m.withdrawn_at is null)
    order by j.scheduled_at,j.id limit least(slots,p_limit) for update of j skip locked
  )
  update kw_community.extraction_jobs j set status='running',attempts=j.attempts+1,
    started_at=clock_timestamp(),lease_token=gen_random_uuid(),
    lease_until=clock_timestamp()+interval '30 seconds'
  from due where j.id=due.id
  returning j.id,j.entry_id,j.source_revision,j.source_hash,j.prompt_version,j.schema_version,
    j.attempts,j.lease_token,j.lease_until;
end $$;
revoke all on function kw_community.claim_extractions(integer) from public,anon,authenticated,service_role;

create or replace function kw_community.settle_extraction(p_id uuid,p_token uuid,p_outcome text,p_model text default null,p_candidates jsonb default null,p_error text default null)
returns text language plpgsql security definer set search_path='' as $$
declare job kw_community.extraction_jobs;
next_status text;
begin
  if p_outcome is null or p_outcome not in ('success','permanent','transient','timeout','lease_expired')
    then raise exception 'Invalid outcome'; end if;
  select * into job from kw_community.extraction_jobs
    where id=p_id and lease_token=p_token and status='running' for update;
  if not found or (job.lease_until<=clock_timestamp())<>(p_outcome='lease_expired')
    then return 'lost'; end if;
  if not exists(select from kw_community.entries e join kw_community.processing_permissions m
    on m.account=e.author and m.entry_id=e.id where e.id=job.entry_id and e.state='published'
      and e.revision=job.source_revision and m.intelligence_permission and m.withdrawn_at is null) then
    update kw_community.extraction_jobs set status='cancelled',completed_at=clock_timestamp(),
      lease_token=null,lease_until=null where id=job.id;
    return 'cancelled';
  end if;
  if p_outcome='success' and (p_candidates is null or jsonb_typeof(p_candidates)<> 'array')
    then p_outcome:='permanent'; p_error:='invalid_model_output'; end if;
  if p_outcome='success' and (jsonb_array_length(p_candidates)>100 or octet_length(p_candidates::text)>262144) then
    p_outcome:='permanent';
  end if;
  if p_outcome<>'success' then p_candidates:=null; p_model:=null; end if;
  next_status:=case p_outcome
    when 'success' then 'succeeded'
    when 'permanent' then 'failed'
    else case when job.attempts>=job.max_attempts then 'failed' else 'retry' end end;
  update kw_community.extraction_jobs set status=next_status,
    model_id=coalesce(p_model,model_id),candidates=coalesce(p_candidates,candidates),
    error_code=case when p_outcome='success' then null else p_outcome end,
    lease_token=null,lease_until=null,completed_at=case when next_status in ('succeeded','failed','cancelled') then clock_timestamp() else null end,
    scheduled_at=case when next_status='retry' then clock_timestamp()+make_interval(secs=>least(300,backoff_seconds*(1<<greatest(0,attempts-1))))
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
  from public,anon,authenticated,service_role;

commit;
