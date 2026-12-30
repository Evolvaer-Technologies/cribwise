begin;

-- A deliberately non-login role. Operators separately provision a dedicated
-- login and its membership; never grant this role to the web authenticator.
create role kw_contributor_cleanup_worker nologin noinherit;

create table private.cribwise_contributor_cleanup_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('review','account')),
  account uuid not null references auth.users(id) on delete cascade,
  listing_id uuid,
  object_key text,
  action text check (action in ('approve','reject','revoke')),
  ticket text check (ticket ~ '^[A-Z]{2,8}-[0-9]{1,12}$'),
  reviewer uuid,
  status text not null default 'queued'
    check (status in ('queued','retry','running','completed','cancelled')),
  attempts integer not null default 0 check (attempts >= 0),
  scheduled_at timestamptz not null default clock_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  error_code text check (error_code in ('storage','database','ambiguous','lease_expired')),
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  check ((status = 'running') = (lease_token is not null and lease_until is not null)),
  check (
    (kind = 'review' and listing_id is not null
      and ((status='completed' and object_key is null)
        or (status<>'completed' and object_key is not null and object_key<>''))
      and action is not null and ticket is not null and reviewer is not null)
    or (kind = 'account' and listing_id is null and action is null
      and ticket is null and reviewer is null)
  )
);
alter table private.cribwise_contributor_cleanup_jobs enable row level security;
revoke all on private.cribwise_contributor_cleanup_jobs from public,anon,authenticated,service_role;
create unique index cribwise_cleanup_one_review
  on private.cribwise_contributor_cleanup_jobs(account,listing_id)
  where kind='review' and status in ('queued','retry','running');
create unique index cribwise_cleanup_one_account
  on private.cribwise_contributor_cleanup_jobs(account)
  where kind='account' and status in ('queued','retry','running');
create index cribwise_cleanup_due
  on private.cribwise_contributor_cleanup_jobs(scheduled_at,id)
  where status in ('queued','retry','running');

-- Only the finalizer can create this transaction-scoped authorization. A
-- caller-controlled GUC is not a suitable authorization for the trigger.
create table private.cribwise_contributor_cleanup_authorizations (
  backend integer not null,
  transaction_id bigint not null,
  account uuid not null,
  listing_id uuid not null,
  object_key text not null,
  primary key (backend,transaction_id,account,listing_id)
);
alter table private.cribwise_contributor_cleanup_authorizations enable row level security;
revoke all on private.cribwise_contributor_cleanup_authorizations from public,anon,authenticated,service_role;

create or replace function kw_community.guard_contributor_document_reference() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and
    (new.status,new.authority_status,new.authority_reviewed_at,new.authority_reviewer,
      new.reviewed_at,new.reviewer)
    is distinct from
    (old.status,old.authority_status,old.authority_reviewed_at,old.authority_reviewer,
      old.reviewed_at,old.reviewer)
    and exists (
      select from private.cribwise_contributor_cleanup_jobs j
      where j.kind='review' and j.account=old.account and j.listing_id=old.listing_id
        and j.status in ('queued','retry','running')
        and not exists (
          select from private.cribwise_contributor_cleanup_authorizations a
          where a.backend=pg_backend_pid() and a.transaction_id=txid_current()
            and a.account=old.account and a.listing_id=old.listing_id
            and a.object_key=j.object_key
        )
    )
    then raise exception 'Verification decision is awaiting document cleanup'; end if;
  if old.document_object_key is not null then
    if tg_op='DELETE' then
      raise exception 'Verification document cleanup required before claim deletion';
    end if;
    if (new.account,new.listing_id,new.document_object_key,new.document_name,
        new.document_mime,new.document_size_bytes)
      is distinct from
      (old.account,old.listing_id,old.document_object_key,old.document_name,
        old.document_mime,old.document_size_bytes)
    then
      if (new.account,new.listing_id) is distinct from (old.account,old.listing_id)
        or new.document_object_key is not null or new.document_name is not null
        or new.document_mime is not null or new.document_size_bytes is not null
        or not exists (
          select from private.cribwise_contributor_cleanup_authorizations a
          where a.backend=pg_backend_pid() and a.transaction_id=txid_current()
            and a.account=old.account and a.listing_id=old.listing_id
            and a.object_key=old.document_object_key
        )
      then raise exception 'Verification document cleanup required before changing its reference'; end if;
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function kw_community.guard_contributor_document_reference()
  from public,anon,authenticated,service_role,kw_contributor_cleanup_worker;

-- A deletion request cannot be cancelled or restarted once cleanup begins.
create function private.cribwise_guard_cleanup_deletion_request() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.status='processing' and new is distinct from old then
    raise exception 'Account deletion is already processing';
  end if;
  return new;
end $$;
revoke all on function private.cribwise_guard_cleanup_deletion_request()
  from public,anon,authenticated,service_role,kw_contributor_cleanup_worker;
create trigger guard_cleanup_deletion_request before update
  on private.cribwise_account_deletion_requests
  for each row execute function private.cribwise_guard_cleanup_deletion_request();

-- Retain the original no-document decision and authority behavior verbatim.
alter function public.cribwise_admin_contributor_verification(text,text,uuid,uuid)
  rename to cribwise_admin_contributor_verification_v105;
alter function public.cribwise_admin_contributor_verification_v105(text,text,uuid,uuid)
  set schema private;
revoke all on function private.cribwise_admin_contributor_verification_v105(text,text,uuid,uuid)
  from public,anon,authenticated,service_role,kw_contributor_cleanup_worker;

create function public.cribwise_admin_contributor_verification(
  p_action text,p_ticket text,p_account uuid,p_listing_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  claim kw_community.listing_contributor_claims;
  existing private.cribwise_contributor_cleanup_jobs;
  deletion_status text;
  job_id uuid;
begin
  if p_action is null or p_action not in ('queue','approve','reject','revoke','verify_authority','revoke_authority')
    or p_ticket is not null and p_ticket !~ '^[A-Z]{2,8}-[0-9]{1,12}$'
    then raise exception 'Invalid verification action'; end if;
  perform cribwise_admin.authorize('review');
  if p_action='queue' then
    return private.cribwise_admin_contributor_verification_v105(p_action,p_ticket,p_account,p_listing_id);
  end if;
  if p_ticket is null or p_account is null or p_listing_id is null
    then raise exception 'Ticket, account and listing are required'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended(p_account::text,106))
    then raise exception 'Contributor cleanup is busy; retry'; end if;
  select r.status into deletion_status from private.cribwise_account_deletion_requests r
    where r.account=p_account for update;
  if deletion_status='processing'
    then raise exception 'Account deletion is already processing'; end if;
  perform from kw_community.contributor_roles where account=p_account for update;
  if not found then raise exception 'Contributor unavailable'; end if;
  select * into claim from kw_community.listing_contributor_claims
    where account=p_account and listing_id=p_listing_id for update;
  if not found then raise exception 'Claim unavailable'; end if;
  if claim.document_object_key is null then
    return private.cribwise_admin_contributor_verification_v105(p_action,p_ticket,p_account,p_listing_id);
  end if;
  if p_action not in ('approve','reject','revoke') then
    raise exception 'Verification document cleanup required';
  end if;
  if (p_action in ('approve','reject') and claim.status <> 'pending')
    or (p_action='revoke' and claim.status <> 'verified')
    then raise exception 'Invalid verification transition'; end if;
  select * into existing from private.cribwise_contributor_cleanup_jobs
    where kind='review' and account=p_account and listing_id=p_listing_id
      and status in ('queued','retry','running');
  if found then
    if (existing.action,existing.ticket,existing.reviewer,existing.object_key)
      is distinct from (p_action,p_ticket,auth.uid(),claim.document_object_key)
      then raise exception 'Another verification decision is awaiting cleanup'; end if;
    job_id:=existing.id;
  else
    insert into private.cribwise_contributor_cleanup_jobs
      (kind,account,listing_id,object_key,action,ticket,reviewer)
      values('review',p_account,p_listing_id,claim.document_object_key,p_action,p_ticket,auth.uid())
      returning id into job_id;
    insert into cribwise_admin.events(actor,operation,target,reference,ticket)
      values(auth.uid(),'contributor_verification.cleanup_requested',p_account,p_listing_id,p_ticket);
  end if;
  return jsonb_build_object('account',p_account,'listingId',p_listing_id,
    'status','cleanup_pending','cleanupJobId',job_id);
end $$;
revoke all on function public.cribwise_admin_contributor_verification(text,text,uuid,uuid)
  from public,anon,authenticated,service_role,kw_contributor_cleanup_worker;
grant execute on function public.cribwise_admin_contributor_verification(text,text,uuid,uuid) to authenticated;

create function private.cribwise_cleanup_assert_storage() returns void
language plpgsql security definer set search_path='' as $$
declare usable boolean;
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null
    or (select count(*) from pg_catalog.pg_attribute a
      where a.attrelid=to_regclass('storage.objects') and a.attnum>0 and not a.attisdropped
        and a.attname in ('bucket_id','name','owner_id','version','archived_at','is_delete_marker','is_versioned'))<>7
    or not exists(select from pg_catalog.pg_attribute a
      where a.attrelid=to_regclass('storage.buckets') and a.attname='versioning_status'
        and a.attnum>0 and not a.attisdropped)
    then raise exception 'Version-aware Storage metadata unavailable'; end if;
  execute 'select not public and versioning_status=''ENABLED'' from storage.buckets where id=$1'
    into usable using 'contributor-verification';
  if usable is distinct from true then raise exception 'Verification bucket is not private and versioned'; end if;
end $$;
revoke all on function private.cribwise_cleanup_assert_storage()
  from public,anon,authenticated,service_role,kw_contributor_cleanup_worker;

-- Workers must treat a non-null object_key as an exact key in the single
-- contributor-verification bucket, never as a prefix for deletion. This
-- helper fails closed if another account has a reference or a known owner.
create function private.cribwise_cleanup_path_safe(p_account uuid,p_listing uuid,p_key text)
returns boolean language plpgsql security definer set search_path='' as $$
declare conflict_found boolean;
begin
  if p_key is null or p_key='' or to_regclass('storage.objects') is null then return false; end if;
  if exists(select from kw_community.listing_contributor_claims c
    where c.document_object_key=p_key
      and (c.account<>p_account or (p_listing is not null and c.listing_id<>p_listing)))
    then return false; end if;
  execute 'select exists(select from storage.objects where bucket_id=$1 and name=$2
    and owner_id is not null and owner_id<>$3)'
    into conflict_found using 'contributor-verification',p_key,p_account::text;
  return not conflict_found;
end $$;
revoke all on function private.cribwise_cleanup_path_safe(uuid,uuid,text)
  from public,anon,authenticated,service_role,kw_contributor_cleanup_worker;

-- This probes the Storage metadata, not the Storage API. It is an additional
-- fence, not a substitute for the worker's version-aware API absence check.
create function private.cribwise_cleanup_path_absent(p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare present boolean;
begin
  if p_key is null or p_key='' or to_regclass('storage.objects') is null
    then raise exception 'Storage metadata unavailable'; end if;
  execute 'select exists(select from storage.objects where bucket_id=$1 and name=$2)'
    into present using 'contributor-verification',p_key;
  return not present;
end $$;
revoke all on function private.cribwise_cleanup_path_absent(text)
  from public,anon,authenticated,service_role,kw_contributor_cleanup_worker;

-- Claim is called in its own committed transaction. Account discovery is
-- bounded and leaves document-free requests to the existing deletion worker.
create function private.claim_cribwise_contributor_cleanup(p_limit integer default 10)
returns table(outcome text,job_id uuid,kind text,account uuid,listing_id uuid,object_key text,
  attempts integer,lease_token uuid,lease_until timestamptz)
language plpgsql security definer set search_path='' as $$
declare
  request_row record;
  candidate private.cribwise_contributor_cleanup_jobs;
  next_key text;
  acquired uuid;
begin
  if p_limit is null or p_limit not between 1 and 4
    or current_setting('transaction_isolation')<>'read committed'
    then raise exception 'Invalid cleanup claim'; end if;
  perform private.cribwise_cleanup_assert_storage();

  for request_row in
    select r.account from private.cribwise_account_deletion_requests r
    where r.status='requested' and r.requested_at<=statement_timestamp()-interval '24 hours'
      and kw_community.contributor_documents_block_deletion(r.account)
      and not exists(select from private.cribwise_contributor_cleanup_jobs j
        where j.kind='account' and j.account=r.account and j.status in ('queued','retry','running'))
    order by r.requested_at,r.account limit p_limit for update of r skip locked
  loop
    -- Try-lock instead of waiting while holding a deletion-request row lock.
    if not pg_try_advisory_xact_lock(hashtextextended(request_row.account::text,106)) then
      continue;
    end if;
    update private.cribwise_account_deletion_requests set status='processing'
      where private.cribwise_account_deletion_requests.account=request_row.account and status='requested';
    with cancelled as (
      update private.cribwise_contributor_cleanup_jobs j
        set status='cancelled',lease_token=null,lease_until=null,completed_at=clock_timestamp()
        where j.kind='review' and j.account=request_row.account and j.status in ('queued','retry','running')
        returning j.reviewer,j.account,j.listing_id,j.ticket
    )
    insert into cribwise_admin.events(actor,operation,target,reference,ticket)
      select c.reviewer,'contributor_verification.cleanup_cancelled',c.account,c.listing_id,c.ticket
      from cancelled c;
    insert into private.cribwise_contributor_cleanup_jobs(kind,account)
      values('account',request_row.account);
  end loop;

  for candidate in
    select j.* from private.cribwise_contributor_cleanup_jobs j
    where (j.status in ('queued','retry') and j.scheduled_at<=clock_timestamp())
      or (j.status='running' and j.lease_until<=clock_timestamp())
    order by case when j.status='running' then j.lease_until else j.scheduled_at end,j.id
    limit p_limit for update of j skip locked
  loop
    next_key:=candidate.object_key;
    if candidate.kind='account' and next_key is null then
      select c.document_object_key into next_key from kw_community.listing_contributor_claims c
        where c.account=candidate.account and c.document_object_key is not null
        order by c.listing_id limit 1;
      if next_key is null then
        execute 'select name from storage.objects where bucket_id=$1 and owner_id=$2 order by name limit 1'
          into next_key using 'contributor-verification',candidate.account::text;
      end if;
    end if;
    if next_key is not null and not private.cribwise_cleanup_path_safe(candidate.account,candidate.listing_id,next_key) then
      update private.cribwise_contributor_cleanup_jobs j set status='retry',
        object_key=next_key,attempts=j.attempts+1,error_code='ambiguous',
        scheduled_at=clock_timestamp()+interval '15 minutes',lease_token=null,lease_until=null
        where j.id=candidate.id
        returning j.id,j.kind,j.account,j.listing_id,j.object_key,j.attempts,j.lease_token,j.lease_until
        into job_id,kind,account,listing_id,object_key,attempts,lease_token,lease_until;
      outcome:='ambiguous';
      return next;
      continue;
    end if;
    acquired:=gen_random_uuid();
    update private.cribwise_contributor_cleanup_jobs j set status='running',
      object_key=next_key,attempts=j.attempts+1,error_code=null,
      lease_token=acquired,lease_until=clock_timestamp()+interval '5 minutes'
      where j.id=candidate.id
      returning j.id,j.kind,j.account,j.listing_id,j.object_key,j.attempts,j.lease_token,j.lease_until
      into job_id,kind,account,listing_id,object_key,attempts,lease_token,lease_until;
    outcome:='claimed';
    return next;
  end loop;
end $$;
revoke all on function private.claim_cribwise_contributor_cleanup(integer)
  from public,anon,authenticated,service_role;

-- The worker must first delete all versions and delete markers by exact
-- (path,versionId), then independently list until absence is confirmed.
create function private.finalize_cribwise_contributor_cleanup(p_job uuid,p_token uuid)
returns text language plpgsql security definer set search_path='' as $$
declare
  job private.cribwise_contributor_cleanup_jobs;
  claim kw_community.listing_contributor_claims;
  remaining boolean;
begin
  select * into job from private.cribwise_contributor_cleanup_jobs j
    where j.id=p_job and j.status='running' and j.lease_token=p_token
      and j.lease_until>clock_timestamp() for update;
  if not found then return 'lost'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended(job.account::text,106))
    then raise exception 'Contributor cleanup is busy; retry'; end if;
  perform private.cribwise_cleanup_assert_storage();
  if job.object_key is not null then
    if not private.cribwise_cleanup_path_safe(job.account,job.listing_id,job.object_key)
      then raise exception 'Ambiguous document ownership'; end if;
    if not private.cribwise_cleanup_path_absent(job.object_key)
      then raise exception 'Verification document versions remain'; end if;
  end if;
  if job.kind='review' then
    perform from kw_community.contributor_roles where account=job.account for update;
    if not found then raise exception 'Contributor unavailable'; end if;
    select * into claim from kw_community.listing_contributor_claims
      where account=job.account and listing_id=job.listing_id for update;
    if not found or claim.document_object_key is distinct from job.object_key
      or (job.action in ('approve','reject') and claim.status<>'pending')
      or (job.action='revoke' and claim.status<>'verified')
      then raise exception 'Verification claim changed'; end if;
  else
    perform from private.cribwise_account_deletion_requests r
      where r.account=job.account and r.status='processing' for update;
    if not found then raise exception 'Account deletion request changed'; end if;
  end if;

  if job.object_key is not null then
    insert into private.cribwise_contributor_cleanup_authorizations
      (backend,transaction_id,account,listing_id,object_key)
      select pg_backend_pid(),txid_current(),c.account,c.listing_id,c.document_object_key
      from kw_community.listing_contributor_claims c
      where c.account=job.account and c.document_object_key=job.object_key
        and (job.kind='account' or c.listing_id=job.listing_id);
    update kw_community.listing_contributor_claims c set document_object_key=null,
      document_name=null,document_mime=null,document_size_bytes=null,updated_at=clock_timestamp()
      where c.account=job.account and c.document_object_key=job.object_key
        and (job.kind='account' or c.listing_id=job.listing_id);
  end if;

  if job.kind='review' then
    update kw_community.listing_contributor_claims
      set status=case job.action when 'approve' then 'verified' when 'revoke' then 'revoked' else 'rejected' end,
        authority_status='unverified',authority_reviewed_at=null,authority_reviewer=null,
        reviewed_at=clock_timestamp(),reviewer=job.reviewer,updated_at=clock_timestamp()
      where account=job.account and listing_id=job.listing_id;
    update kw_community.contributor_roles
      set verification_status=case when job.action='approve' then 'verified'
        when exists(select from kw_community.listing_contributor_claims
          where account=job.account and status='verified') then 'verified'
        when job.action='revoke' then 'revoked' else 'rejected' end,
        verified_at=case job.action when 'approve' then clock_timestamp() else null end,
        updated_at=clock_timestamp()
      where account=job.account;
    insert into cribwise_admin.events(actor,operation,target,reference,ticket)
      values(job.reviewer,'contributor_verification.'||job.action,job.account,job.listing_id,job.ticket);
    delete from private.cribwise_contributor_cleanup_authorizations a
      where a.backend=pg_backend_pid() and a.transaction_id=txid_current();
    update private.cribwise_contributor_cleanup_jobs set status='completed',object_key=null,
      lease_token=null,lease_until=null,completed_at=clock_timestamp() where id=job.id;
    return 'completed';
  end if;

  delete from private.cribwise_contributor_cleanup_authorizations a
    where a.backend=pg_backend_pid() and a.transaction_id=txid_current();
  remaining:=kw_community.contributor_documents_block_deletion(job.account);
  if remaining then
    update private.cribwise_contributor_cleanup_jobs set status='queued',object_key=null,
      scheduled_at=clock_timestamp(),lease_token=null,lease_until=null,error_code=null where id=job.id;
    return 'more';
  end if;
  -- The existing auth.users guard is still enforced. Account and job rows
  -- cascade only after all referenced and owned documents have been purged.
  delete from auth.users where id=job.account;
  if not found then raise exception 'Account unavailable'; end if;
  return 'completed';
end $$;
revoke all on function private.finalize_cribwise_contributor_cleanup(uuid,uuid)
  from public,anon,authenticated,service_role;

create function private.fail_cribwise_contributor_cleanup(p_job uuid,p_token uuid,p_error text)
returns text language plpgsql security definer set search_path='' as $$
begin
  if p_error is null or p_error not in ('storage','database','ambiguous')
    then raise exception 'Invalid cleanup error'; end if;
  update private.cribwise_contributor_cleanup_jobs j set status='retry',error_code=p_error,
    scheduled_at=clock_timestamp()+make_interval(secs=>least(900,15*(1<<least(6,greatest(0,j.attempts-1))))),
    lease_token=null,lease_until=null
    where j.id=p_job and j.status='running' and j.lease_token=p_token
      and j.lease_until>clock_timestamp();
  if not found then return 'lost'; end if;
  return 'retry';
end $$;
revoke all on function private.fail_cribwise_contributor_cleanup(uuid,uuid,text)
  from public,anon,authenticated,service_role;

grant usage on schema private to kw_contributor_cleanup_worker;
grant execute on function private.claim_cribwise_contributor_cleanup(integer),
  private.finalize_cribwise_contributor_cleanup(uuid,uuid),
  private.fail_cribwise_contributor_cleanup(uuid,uuid,text)
  to kw_contributor_cleanup_worker;

commit;
