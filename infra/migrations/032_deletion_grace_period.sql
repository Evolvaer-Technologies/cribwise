begin;

create or replace function private.process_cribwise_account_deletions(p_limit integer default 10)
returns uuid[]
language plpgsql
security definer
set search_path=''
as $$
declare
  targets uuid[];
  target uuid;
begin
  if p_limit is null or p_limit not between 1 and 100
    then raise exception 'Invalid deletion batch size'; end if;

  select coalesce(array_agg(r.account order by r.requested_at,r.account),array[]::uuid[])
  into targets
  from (
    select account,requested_at
    from private.cribwise_account_deletion_requests
    where status='requested' and requested_at <= statement_timestamp() - interval '24 hours'
    order by requested_at,account
    limit p_limit
    for update skip locked
  ) r;

  if coalesce(array_length(targets,1),0)=0 then return targets; end if;

  update private.cribwise_account_deletion_requests
  set status='processing'
  where account=any(targets) and status='requested';

  foreach target in array targets loop
    delete from auth.users where id=target;
  end loop;

  return targets;
end;
$$;

revoke all on function private.process_cribwise_account_deletions(integer) from public,anon,authenticated;

grant usage on schema private to service_role;
grant execute on function private.process_cribwise_account_deletions(integer) to service_role;

create or replace function public.cancel_cribwise_account_deletion()
returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  if (select auth.uid()) is null then raise exception 'Sign in required'; end if;
  update private.cribwise_account_deletion_requests
    set status='cancelled',completed_at=clock_timestamp()
    where account=(select auth.uid()) and status='requested';
  if not found then raise exception 'No pending deletion request to cancel.'; end if;
end;
$$;

commit;
