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
    where status='requested'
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

do $$
begin
  if exists(select 1 from pg_roles where rolname='service_role') then
    execute 'grant execute on function private.process_cribwise_account_deletions(integer) to service_role';
  end if;
end;
$$;

commit;
