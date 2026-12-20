begin;

create table if not exists private.cribwise_account_deletion_requests (
  account uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default clock_timestamp(),
  confirm_email text,
  status text not null default 'requested'
    check(status in ('requested','processing','completed','cancelled')),
  completed_at timestamptz
);
revoke all on private.cribwise_account_deletion_requests from public,anon,authenticated;
alter table private.cribwise_account_deletion_requests enable row level security;

create function public.request_cribwise_account_deletion(p_confirm_email text)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare who uuid := (select auth.uid()); user_email text;
begin
  if who is null then raise exception 'Sign in to delete this account'; end if;
  select email into user_email from auth.users where id=who;
  if lower(btrim(p_confirm_email)) is distinct from lower(btrim(coalesce(user_email,'')))
    then raise exception 'Confirmation email does not match'; end if;
  insert into private.cribwise_account_deletion_requests(account,confirm_email,status)
    values(who,lower(btrim(user_email)),'requested')
    on conflict(account) do update set
      confirm_email=excluded.confirm_email,status='requested',
      requested_at=clock_timestamp(),completed_at=null;
  return who;
end;
$$;

create function public.cancel_cribwise_account_deletion()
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
end;
$$;

revoke all on function public.request_cribwise_account_deletion(text) from public,anon;
revoke all on function public.cancel_cribwise_account_deletion() from public,anon;
grant execute on function public.request_cribwise_account_deletion(text) to authenticated;
grant execute on function public.cancel_cribwise_account_deletion() to authenticated;
commit;
