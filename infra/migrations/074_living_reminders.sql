begin;

create table cribwise_living.dates(
 id uuid primary key default gen_random_uuid(),
 home uuid not null references cribwise_living.homes on delete cascade,
 kind text not null, due date not null,
 unique(home,kind)
);
insert into cribwise_living.dates(home,kind,due)
 select id,kind,due from cribwise_living.homes h cross join lateral
 (values('Tenancy starts',h.starts),('Tenancy ends',h.ends),('Renewal',h.renewal)) d(kind,due) where due is not null;
create function cribwise_living.sync_dates() returns trigger language plpgsql set search_path='' as $$
begin
 delete from cribwise_living.dates where home=new.id;
 insert into cribwise_living.dates(home,kind,due)
 select new.id,kind,due from (values('Tenancy starts',new.starts),('Tenancy ends',new.ends),
   ('Renewal',new.renewal)) d(kind,due) where due is not null;
 return new;
end $$;
revoke all on function cribwise_living.sync_dates() from public;
create trigger living_dates after insert or update of starts,ends,renewal on cribwise_living.homes
 for each row execute function cribwise_living.sync_dates();

create function public.update_cribwise_tenancy(p_home uuid,p_start date,p_end date default null,p_renewal date default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 update cribwise_living.homes set starts=p_start,ends=p_end,renewal=p_renewal
   where id=p_home and owner_id=cribwise_living.actor();
 if not found then raise exception 'Residence unavailable'; end if;
end $$;
revoke all on function public.update_cribwise_tenancy(uuid,date,date,date) from public,anon,authenticated,service_role;
grant execute on function public.update_cribwise_tenancy(uuid,date,date,date) to authenticated;
create table cribwise_living.reads(
 account uuid references auth.users on delete cascade,
 home uuid references cribwise_living.homes on delete cascade,
 reminder uuid, read_at timestamptz not null default now(),
 primary key(account,reminder)
);

-- Compute only in-app reminders at read time. Never enqueue occupancy in a shared event stream.
create function cribwise_living.reminders()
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
 where (p.account_id is null or 'financial'=any(p.categories)) and
   (now() at time zone coalesce(p.timezone,'UTC'))::date between i.due-i.lead_days and i.due+7
$$;
revoke all on function cribwise_living.reminders() from public;

create or replace function public.list_cribwise_monitor_alerts(p_limit integer default 50)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(item order by stamp desc,identifier),'[]') from (
  select * from (
   select to_jsonb(a)||jsonb_build_object('matchResult',n.match_result,'title',n.title,'summary',n.summary,
     'deep_link',n.deep_link) as item,a.created_at as stamp,a.id as identifier
   from cribwise_monitoring.list_alerts(p_limit) a join cribwise_monitoring.alerts n on n.id=a.id
   union all
   select jsonb_build_object('id',id,'category','financial','title',title,
     'summary','My Home · '||to_char(due,'YYYY-MM-DD'),'deep_link','/my-home',
     'created_at',visible_at,'occurred_at',visible_at,'read_at',read_at),visible_at,id
   from cribwise_living.reminders()
  ) combined order by stamp desc,identifier limit p_limit
 ) page
$$;
create or replace function public.mark_cribwise_monitor_alert_read(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 select home into target from cribwise_living.reminders() where id=p_id;
 if not found then perform cribwise_monitoring.mark_alert_read(p_id); return; end if;
 insert into cribwise_living.reads(account,home,reminder) values(auth.uid(),target,p_id) on conflict do nothing;
end $$;

alter table cribwise_living.dates enable row level security;
alter table cribwise_living.reads enable row level security;
revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
