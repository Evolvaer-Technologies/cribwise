begin;

-- Complete private-group lifecycle without exposing invite or membership tables.
create function public.revoke_cribwise_group_invite(p_group_id uuid,p_token uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  if not exists (
    select 1 from public.cribwise_groups
    where id=p_group_id and owner_id=(select auth.uid())
  ) then raise exception 'Only the group owner can revoke invitations'; end if;
  delete from public.cribwise_group_invites
  where token=p_token and group_id=p_group_id and accepted_at is null;
  if not found then raise exception 'Invitation unavailable'; end if;
end;
$$;

create function public.leave_cribwise_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare who uuid := (select auth.uid());
begin
  if who is null then raise exception 'Sign in before leaving a group'; end if;
  if exists (
    select 1 from public.cribwise_groups
    where id=p_group_id and owner_id=who
  ) then raise exception 'The owner cannot leave; delete the group instead'; end if;
  delete from public.cribwise_group_members
  where group_id=p_group_id and user_id=who and role='member';
  if not found then raise exception 'Membership unavailable'; end if;
end;
$$;

create function public.delete_cribwise_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  if not exists (
    select 1 from public.cribwise_groups
    where id=p_group_id and owner_id=(select auth.uid())
  ) then raise exception 'Only the group owner can delete the group'; end if;
  delete from public.cribwise_groups where id=p_group_id;
end;
$$;

revoke all on function public.revoke_cribwise_group_invite(uuid,uuid) from public,anon;
revoke all on function public.leave_cribwise_group(uuid) from public,anon;
revoke all on function public.delete_cribwise_group(uuid) from public,anon;
grant execute on function public.revoke_cribwise_group_invite(uuid,uuid) to authenticated;
grant execute on function public.leave_cribwise_group(uuid) to authenticated;
grant execute on function public.delete_cribwise_group(uuid) to authenticated;
commit;
