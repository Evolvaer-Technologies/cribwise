begin;

-- One employee response per pilot across programmes prevents overlapping cohorts.
create table cribwise_business.pilot_feedback(
 account_id uuid primary key references auth.users on delete cascade,
 programme_id uuid not null references cribwise_business.relocation_programmes on delete cascade,
 moved boolean not null, satisfaction integer not null check(satisfaction between 1 and 5),
 search_hours integer not null check(search_hours between 0 and 1000),
 feasible boolean
);
create table cribwise_business.pilot_offers(
 organization_id uuid primary key references cribwise_commerce.organizations on delete cascade,
 gbp_minor integer not null check(gbp_minor between 0 and 100000000)
);
alter table cribwise_business.pilot_feedback enable row level security;
alter table cribwise_business.pilot_offers enable row level security;
revoke all on cribwise_business.pilot_feedback,cribwise_business.pilot_offers from public,anon,authenticated,service_role;

create function public.cribwise_pilot_feedback(p_programme uuid,p_moved boolean,p_rating integer,p_hours integer,p_feasible boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from cribwise_business.relocation_programmes where id=p_programme and status='open' for share;
  if not found or not cribwise_business.participates(p_programme,auth.uid())
    or exists(select from cribwise_business.report_releases where programme_id=p_programme)
    then raise exception 'Pilot unavailable'; end if;
  if p_rating is null then
    delete from cribwise_business.pilot_feedback where account_id=auth.uid() and programme_id=p_programme;
  else
    insert into cribwise_business.pilot_feedback values(auth.uid(),p_programme,p_moved,p_rating,p_hours,p_feasible)
    on conflict(account_id) do update set moved=p_moved,satisfaction=p_rating,search_hours=p_hours,feasible=p_feasible
      where pilot_feedback.programme_id=p_programme;
    if not found then raise exception 'Already participating'; end if;
  end if;
end $$;
revoke all on function public.cribwise_pilot_feedback(uuid,boolean,integer,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_pilot_feedback(uuid,boolean,integer,integer,boolean) to authenticated;

create function public.cribwise_pilot_offer(p_org uuid,p_pence integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not cribwise_commerce.can_manage_organization(auth.uid(),p_org) then raise exception 'Pilot unavailable'; end if;
  insert into cribwise_business.pilot_offers values(p_org,p_pence)
    on conflict(organization_id) do update set gbp_minor=p_pence;
end $$;
revoke all on function public.cribwise_pilot_offer(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_pilot_offer(uuid,integer) to authenticated;

create function cribwise_business.release_pilot() returns trigger language plpgsql set search_path='' as $$
begin
  insert into cribwise_business.report_releases(programme_id,indicators)
  select new.id,case when count(*)<10 then 'null'::jsonb else jsonb_build_object(
    'completionPercent',case when least(count(*) filter(where moved),count(*) filter(where not moved))>=10
      then round(avg(moved::int)*10)*10 end,
    'meanSatisfaction',round(avg(satisfaction)),
    'medianSearchHours',round(percentile_cont(0.5) within group(order by search_hours)),
    'reportedFeasiblePercent',case when least(count(*) filter(where feasible),count(*) filter(where not feasible))>=10
      then round(avg(feasible::int)*10)*10 end) end
  from cribwise_business.pilot_feedback f where programme_id=new.id
    and cribwise_business.participates(new.id,f.account_id)
  on conflict do nothing;
  return null;
end $$;
revoke all on function cribwise_business.release_pilot() from public;
create trigger release_pilot after update of status on cribwise_business.relocation_programmes
 for each row when(new.status='closed' and old.status<>'closed') execute function cribwise_business.release_pilot();

commit;
