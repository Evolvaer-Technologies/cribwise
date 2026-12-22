begin;

alter table cribwise_living.homes add column closed_at timestamptz;

create function cribwise_living.require_owner(target uuid,writable boolean default true)
returns void language plpgsql set search_path='' as $$
begin
 perform 1 from cribwise_living.homes where id=target and owner_id=cribwise_living.actor()
   and (not writable or closed_at is null) for update;
 if not found then raise exception 'Residence unavailable'; end if;
end $$;
revoke all on function cribwise_living.require_owner(uuid,boolean) from public;

create or replace function public.list_cribwise_residences()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'name',h.name,'currency',h.currency,'closedAt',h.closed_at,
   'role',case when h.owner_id=m.account then 'owner' else 'member' end,'memberId',m.id,
   'tenancy',case when h.owner_id=m.account then jsonb_build_object('start',h.starts,'end',h.ends,'renewal',h.renewal) end,
   'members',(select jsonb_agg(jsonb_build_object('id',x.id,'name',x.nickname) order by x.nickname,x.id)
     from cribwise_living.members x where x.home=h.id and x.account is not null and x.removed_at is null))
   order by h.created_at desc,h.id),'[]')
 from cribwise_living.homes h join cribwise_living.members m on m.home=h.id
 where m.account=cribwise_living.actor() and m.removed_at is null
$$;

create function public.close_cribwise_residence(p_home uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform cribwise_living.require_owner(p_home);
 delete from cribwise_living.invites where home=p_home;
 update cribwise_living.members set account=null where home=p_home and account<>cribwise_living.actor();
 update cribwise_living.homes set closed_at=clock_timestamp() where id=p_home;
end $$;
revoke all on function public.close_cribwise_residence(uuid) from public,anon,authenticated,service_role;
grant execute on function public.close_cribwise_residence(uuid) to authenticated;

-- Existing entry points must also reject writes to archived homes.
create function cribwise_living.guard_archive() returns trigger language plpgsql set search_path='' as $$
declare target uuid;
begin
 if tg_table_name='contributions' then
   select home into target from cribwise_living.allocations where id=new.allocation;
 elsif tg_table_name='utilities' then
   select home into target from cribwise_living.expenses where id=new.expense;
 else target:=new.home; end if;
 perform 1 from cribwise_living.homes where id=target and closed_at is null for share;
 if not found then raise exception 'Home closed'; end if;
 return new;
end $$;
revoke all on function cribwise_living.guard_archive() from public;
create trigger guard_archive before insert on cribwise_living.invites
 for each row execute function cribwise_living.guard_archive();
create trigger guard_archive before insert on cribwise_living.members
 for each row execute function cribwise_living.guard_archive();
create trigger guard_archive before insert on cribwise_living.series
 for each row execute function cribwise_living.guard_archive();
create trigger guard_archive before insert on cribwise_living.documents
 for each row execute function cribwise_living.guard_archive();
create trigger guard_archive before insert on cribwise_living.contributions
 for each row execute function cribwise_living.guard_archive();
create trigger guard_archive before insert on cribwise_living.utilities
 for each row execute function cribwise_living.guard_archive();
create trigger guard_archive before insert or update on cribwise_living.allocations
 for each row execute function cribwise_living.guard_archive();

create or replace function public.update_cribwise_tenancy(p_home uuid,p_start date,p_end date default null,p_renewal date default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 update cribwise_living.homes set starts=p_start,ends=p_end,renewal=p_renewal
   where id=p_home and closed_at is null and owner_id=cribwise_living.actor();
 if not found then raise exception 'Residence unavailable'; end if;
end $$;
create or replace function public.stop_cribwise_home_expense(p_series uuid,p_from date)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from cribwise_living.series s join cribwise_living.homes h on h.id=s.home
   where s.id=p_series and h.closed_at is null and h.owner_id=cribwise_living.actor() for update of s;
 if not found then raise exception 'Expense unavailable'; end if;
 perform 1 from cribwise_living.allocations a join cribwise_living.expenses e on e.id=a.expense
   where e.series=p_series and e.due>=p_from for update of a;
 if exists(select from cribwise_living.expenses e join cribwise_living.allocations a on e.id=a.expense
   join cribwise_living.contributions c on c.allocation=a.id where e.series=p_series and e.due>=p_from)
   then raise exception 'Recorded contributions exist'; end if;
 delete from cribwise_living.expenses where series=p_series and due>=p_from;
 if not exists(select from cribwise_living.expenses where series=p_series) then
   delete from cribwise_living.series where id=p_series;
 else
   update cribwise_living.series set last_due=(select max(due) from cribwise_living.expenses where series=p_series)
     where id=p_series;
 end if;
end $$;
create or replace function cribwise_living.reminders()
returns table(id uuid,home uuid,title text,due date,visible_at timestamptz,read_at timestamptz)
language sql stable set search_path='' as $$
 with items as (
   select d.id,d.home,d.kind,d.due,30 as lead_days from cribwise_living.dates d
   join cribwise_living.homes h on d.home=h.id where h.owner_id=cribwise_living.actor()
   union all
   select a.id,a.home,case when a.accepted_at is null then 'Expense share to review' else 'Household expense due' end,
     e.due,7 from cribwise_living.allocations a
   join cribwise_living.members m on a.member=m.id join cribwise_living.expenses e on e.id=a.expense
   where m.account=cribwise_living.actor() and m.removed_at is null
     and a.amount>(select coalesce(sum(c.amount),0) from cribwise_living.contributions c where c.allocation=a.id)
 )
 select i.id,i.home,i.kind,i.due,(i.due-i.lead_days)::timestamp at time zone coalesce(p.timezone,'UTC'),r.read_at
 from items i left join cribwise_living.reads r on r.reminder=i.id and r.account=auth.uid()
 left join cribwise_monitoring.notification_preferences p on p.account_id=auth.uid()
 where exists(select from cribwise_living.homes h where h.id=i.home and h.closed_at is null) and (p.account_id is null or 'financial'=any(p.categories)) and
   (now() at time zone coalesce(p.timezone,'UTC'))::date between i.due-i.lead_days and i.due+7
$$;

create function public.correct_cribwise_contribution(p_id uuid,p_amount bigint)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid; maximum bigint;
begin
 select a.id,a.amount into target,maximum from cribwise_living.allocations a
 join cribwise_living.members m on m.id=a.member
 join cribwise_living.contributions c on c.allocation=a.id
 join cribwise_living.homes h on h.id=a.home and h.closed_at is null
 where c.id=p_id and m.account=cribwise_living.actor() and m.removed_at is null
 for update of a for share of m,h;
 if not found then raise exception 'Contribution unavailable'; end if;
 if p_amount=0 then
   delete from cribwise_living.contributions where id=p_id;
 elsif p_amount>0 and (select coalesce(sum(amount),0) from cribwise_living.contributions
     where allocation=target and id<>p_id)+p_amount<=maximum then
   update cribwise_living.contributions set amount=p_amount where id=p_id;
 else raise exception 'Invalid contribution'; end if;
end $$;
revoke all on function public.correct_cribwise_contribution(uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.correct_cribwise_contribution(uuid,bigint) to authenticated;

create function public.remove_cribwise_utility(p_expense uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from cribwise_living.utilities u using cribwise_living.expenses e,cribwise_living.homes h
 where e.id=p_expense and u.expense=e.id and h.id=e.home and h.owner_id=cribwise_living.actor();
 if not found then raise exception 'Observation unavailable'; end if;
end $$;
revoke all on function public.remove_cribwise_utility(uuid) from public,anon,authenticated,service_role;
grant execute on function public.remove_cribwise_utility(uuid) to authenticated;


revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
