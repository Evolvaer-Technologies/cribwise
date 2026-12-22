begin;

create schema cribwise_living_research;
revoke all on schema cribwise_living_research from public,anon,authenticated,service_role;
-- One response per owner. No labels, member identities, correspondence or documents in releases.
create table cribwise_living_research.permissions(
 account uuid primary key references auth.users on delete cascade,
 evaluation uuid unique not null references cribwise_living.evaluations on delete cascade,
 category text not null check(category in ('room','flat','house')),
 outcome integer not null check(outcome between 1 and 5),
 consented_at timestamptz not null default now(),
 verified_at timestamptz
);
create table cribwise_living_research.pilot(
 account uuid primary key references auth.users on delete cascade,
 home uuid unique not null references cribwise_living.homes on delete cascade,
 enrolled_at timestamptz not null default now(),
 returned_at timestamptz,
 usefulness integer not null check(usefulness between 1 and 5),
 monthly_pence integer not null check(monthly_pence between 0 and 1000000)
);
create table cribwise_living_research.release(
 singleton boolean primary key default true check(singleton),
 released_at timestamptz not null default now(),
 summary jsonb not null
);
alter table cribwise_living_research.permissions enable row level security;
alter table cribwise_living_research.pilot enable row level security;
alter table cribwise_living_research.release enable row level security;
revoke all on all tables in schema cribwise_living_research from public,anon,authenticated,service_role;

create function public.share_cribwise_living_outcome(p_home uuid,p_evaluation uuid,p_category text,p_outcome integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform cribwise_living.require_owner(p_home);
 lock table cribwise_living_research.permissions in row exclusive mode;
 if not exists(select from cribwise_living.evaluations e join cribwise_living.homes h on h.id=e.home
   where e.home=p_home and e.id=p_evaluation and h.starts<=e.month
     and (h.ends is null or h.ends>=(e.month+interval '1 month - 1 day')::date)
     and e.actual=(select sum(s.amount) from cribwise_living.expenses x
       join cribwise_living.series s on s.id=x.series where x.home=e.home
       and x.due>=e.month and x.due<e.month+interval '1 month'))
   or exists(select from cribwise_living_research.release) then raise exception 'Study unavailable'; end if;
 insert into cribwise_living_research.permissions(account,evaluation,category,outcome)
   values(cribwise_living.actor(),p_evaluation,p_category,p_outcome)
 on conflict(account) do update set evaluation=p_evaluation,category=p_category,outcome=p_outcome,
   verified_at=null,consented_at=now()
   where exists(select from cribwise_living.evaluations where id=permissions.evaluation and home=p_home);
 if not found then raise exception 'Study already joined'; end if;
end $$;
revoke all on function public.share_cribwise_living_outcome(uuid,uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.share_cribwise_living_outcome(uuid,uuid,text,integer) to authenticated;

create function public.join_cribwise_living_pilot(p_home uuid,p_usefulness integer,p_pence integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform cribwise_living.require_owner(p_home);
 lock table cribwise_living_research.pilot in row exclusive mode;
 if exists(select from cribwise_living_research.release) then raise exception 'Pilot closed'; end if;
 insert into cribwise_living_research.pilot(account,home,usefulness,monthly_pence)
   values(cribwise_living.actor(),p_home,p_usefulness,p_pence)
 on conflict(account) do update set usefulness=p_usefulness,monthly_pence=p_pence where pilot.home=p_home;
 if not found then raise exception 'Pilot already joined'; end if;
end $$;
revoke all on function public.join_cribwise_living_pilot(uuid,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.join_cribwise_living_pilot(uuid,integer,integer) to authenticated;

create function public.cribwise_living_choices(p_home uuid,p_visit boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=cribwise_living.actor();
begin
 perform cribwise_living.require_owner(p_home,false);
 if p_visit and not exists(select from cribwise_living_research.release) then
   update cribwise_living_research.pilot set returned_at=now() where account=who and home=p_home
     and returned_at is null and now()>=enrolled_at+interval '30 days' and now()<enrolled_at+interval '37 days';
 end if;
 return jsonb_build_object('research',(select to_jsonb(r)-'account' from cribwise_living_research.permissions r
   join cribwise_living.evaluations e on e.id=r.evaluation where r.account=who and e.home=p_home),
   'pilot',(select to_jsonb(p)-'account'-'home' from cribwise_living_research.pilot p where p.home=p_home and p.account=who),
   'released',exists(select from cribwise_living_research.release));
end $$;
revoke all on function public.cribwise_living_choices(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_living_choices(uuid,boolean) to authenticated;

create function public.withdraw_cribwise_living_study(p_home uuid,p_study text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform cribwise_living.require_owner(p_home,false);
 if p_study='research' then
   delete from cribwise_living_research.permissions r using cribwise_living.evaluations e
     where e.id=r.evaluation and e.home=p_home and r.account=cribwise_living.actor();
 elsif p_study='pilot' then
   delete from cribwise_living_research.pilot where home=p_home and account=cribwise_living.actor();
 else raise exception 'Unknown study'; end if;
end $$;
revoke all on function public.withdraw_cribwise_living_study(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.withdraw_cribwise_living_study(uuid,text) to authenticated;

-- Closing a home withdraws outstanding permissions. Corrections require fresh consent.
create function cribwise_living_research.withdraw_on_change() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='homes' then
   delete from cribwise_living_research.permissions r using cribwise_living.evaluations e
     where r.evaluation=e.id and e.home=old.id;
   if new.closed_at is not null then delete from cribwise_living_research.pilot where home=old.id; end if;
 elsif tg_op='INSERT' then
   delete from cribwise_living_research.permissions r using cribwise_living.evaluations e
     where r.evaluation=e.id and e.home=new.home and new.due>=e.month and new.due<e.month+interval '1 month';
 else
   delete from cribwise_living_research.permissions r using cribwise_living.evaluations e
     where r.evaluation=e.id and e.home=old.home and old.due>=e.month and old.due<e.month+interval '1 month';
 end if;
 return null;
end $$;
revoke all on function cribwise_living_research.withdraw_on_change() from public;
create trigger withdraw_living_study after update of closed_at,starts,ends on cribwise_living.homes
 for each row execute function cribwise_living_research.withdraw_on_change();
create trigger withdraw_living_study after insert or delete on cribwise_living.expenses
 for each row execute function cribwise_living_research.withdraw_on_change();


revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
