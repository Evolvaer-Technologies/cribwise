begin;

create table cribwise_business.shared_progress(
 programme_id uuid not null,account_id uuid not null,
 milestone text not null check(milestone in ('searching','shortlisted','secured','moved')),
 primary key(programme_id,account_id),
 foreign key(programme_id,account_id) references cribwise_business.programme_participants on delete cascade
);
alter table cribwise_business.shared_progress enable row level security;
revoke all on cribwise_business.shared_progress from public,anon,authenticated,service_role;

create function public.cribwise_progress(p_programme uuid,p_action text)
returns text language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
  if p_action='withdraw' then
    delete from cribwise_business.shared_progress where programme_id=p_programme and account_id=who;
    return null;
  end if;
  if not cribwise_business.participates(p_programme,who) then raise exception 'Programme unavailable'; end if;
  if p_action<>'read' then
    if not exists(select from cribwise_business.relocation_programmes where id=p_programme and status='open')
      then raise exception 'Sharing unavailable'; end if;
    insert into cribwise_business.shared_progress values(p_programme,who,p_action)
    on conflict(programme_id,account_id) do update set milestone=excluded.milestone;
  end if;
  return (select milestone from cribwise_business.shared_progress where programme_id=p_programme and account_id=who);
end $$;
revoke all on function public.cribwise_progress(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_progress(uuid,text) to authenticated;

commit;
