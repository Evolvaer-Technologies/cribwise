begin;

create table cribwise_living.series(
 id uuid primary key default gen_random_uuid(),
 home uuid not null references cribwise_living.homes on delete cascade,
 label text not null check(length(btrim(label)) between 1 and 100),
 category text not null check(category in ('rent','utility','household')),
 amount bigint not null check(amount between 1 and 99999999999),
 frequency text not null check(frequency in ('once','weekly','monthly','yearly')),
 first_due date not null check(first_due between '1900-01-01' and '2200-12-31'),
 last_due date not null check(last_due>=first_due and last_due<=first_due+interval '5 years'),
 unique(home,id)
);
create table cribwise_living.expenses(
 id uuid primary key default gen_random_uuid(),
 home uuid not null,
 series uuid not null,
 due date not null,
 unique(series,due),unique(home,id),
 foreign key(home,series) references cribwise_living.series(home,id) on delete cascade
);
create index living_expenses_due on cribwise_living.expenses(home,due);
create table cribwise_living.allocations(
 id uuid primary key default gen_random_uuid(),
 home uuid not null,
 expense uuid not null,
 member uuid not null,
 amount bigint not null check(amount between 1 and 99999999999),
 accepted_at timestamptz,
 unique(expense,member),
 foreign key(home,expense) references cribwise_living.expenses(home,id) on delete cascade,
 foreign key(home,member) references cribwise_living.members(home,id) on delete cascade
);
create index living_member_allocations on cribwise_living.allocations(member);
create table cribwise_living.contributions(
 id uuid primary key default gen_random_uuid(),
 allocation uuid not null references cribwise_living.allocations on delete cascade,
 request_id uuid not null,
 amount bigint not null check(amount between 1 and 99999999999),
 recorded_at timestamptz not null default clock_timestamp(),
 unique(allocation,request_id)
);

create function public.add_cribwise_home_expense(p_home uuid,p_label text,p_category text,p_amount bigint,
 p_first date,p_frequency text,p_until date,p_allocations jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 who uuid:=cribwise_living.actor();
 result uuid;
 step interval;
begin
 perform 1 from cribwise_living.homes where id=p_home and owner_id=who for update;
 if not found then raise exception 'Residence unavailable'; end if;
 if p_frequency='once' and p_until<>p_first then raise exception 'Invalid date'; end if;
 if jsonb_typeof(p_allocations) is distinct from 'array' or jsonb_array_length(p_allocations) not between 1 and 20
   or exists(select from jsonb_array_elements(p_allocations) a
     where (a->>'amountMinor') is null or (a->>'amountMinor') !~ '^[1-9][0-9]{0,10}$'
     or not exists(select from cribwise_living.members m where m.id=(a->>'memberId')::uuid
       and m.home=p_home and m.account is not null and m.removed_at is null))
   or (select sum((a->>'amountMinor')::bigint) from jsonb_array_elements(p_allocations) a)<>p_amount
   then raise exception 'Allocations must match the expense'; end if;
 insert into cribwise_living.series(home,label,category,amount,frequency,first_due,last_due)
 values(p_home,btrim(p_label),p_category,p_amount,p_frequency,p_first,p_until) returning id into result;
 step:=case p_frequency when 'weekly' then interval '7 days' when 'monthly' then interval '1 month'
   else interval '1 year' end;
 -- Multiply from the original anchor so February never moves a 31st permanently.
 insert into cribwise_living.expenses(home,series,due)
 select p_home,result,(p_first+n*step)::date from generate_series(0,262) n
 where (p_first+n*step)::date<=p_until;
 insert into cribwise_living.allocations(home,expense,member,amount,accepted_at)
 select p_home,e.id,m.id,(a->>'amountMinor')::bigint,case when m.account=who then now() end
 from cribwise_living.expenses e cross join jsonb_array_elements(p_allocations) a
 join cribwise_living.members m on m.id=(a->>'memberId')::uuid where e.series=result;
 return result;
end $$;
revoke all on function public.add_cribwise_home_expense(uuid,text,text,bigint,date,text,date,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.add_cribwise_home_expense(uuid,text,text,bigint,date,text,date,jsonb) to authenticated;

create function public.confirm_cribwise_home_share(p_allocation uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 update cribwise_living.allocations a set accepted_at=coalesce(accepted_at,now())
 from cribwise_living.members m where a.id=p_allocation and a.member=m.id
   and m.account=cribwise_living.actor() and m.removed_at is null;
 if not found then raise exception 'Share unavailable'; end if;
end $$;
revoke all on function public.confirm_cribwise_home_share(uuid) from public,anon,authenticated,service_role;
grant execute on function public.confirm_cribwise_home_share(uuid) to authenticated;

create function public.record_cribwise_home_contribution(p_allocation uuid,p_amount bigint,p_request uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare total bigint; existing cribwise_living.contributions; result uuid;
begin
 select a.amount into total from cribwise_living.allocations a join cribwise_living.members m on m.id=a.member
 where a.id=p_allocation and a.accepted_at is not null and m.account=cribwise_living.actor()
   and m.removed_at is null for update of a for share of m;
 if not found then raise exception 'Agreed share unavailable'; end if;
 select * into existing from cribwise_living.contributions where allocation=p_allocation and request_id=p_request;
 if found then
   if existing.amount is distinct from p_amount then raise exception 'Request conflict'; end if;
   return existing.id;
 end if;
 if (select coalesce(sum(amount),0) from cribwise_living.contributions where allocation=p_allocation)+p_amount>total
   then raise exception 'Contribution exceeds agreed share'; end if;
 insert into cribwise_living.contributions(allocation,amount,request_id)
   values(p_allocation,p_amount,p_request) returning id into result;
 return result;
end $$;
revoke all on function public.record_cribwise_home_contribution(uuid,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.record_cribwise_home_contribution(uuid,bigint,uuid) to authenticated;

create function public.stop_cribwise_home_expense(p_series uuid,p_from date)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from cribwise_living.series s join cribwise_living.homes h on h.id=s.home
   where s.id=p_series and h.owner_id=cribwise_living.actor() for update of s;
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
revoke all on function public.stop_cribwise_home_expense(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.stop_cribwise_home_expense(uuid,date) to authenticated;

alter table cribwise_living.series enable row level security;
alter table cribwise_living.expenses enable row level security;
alter table cribwise_living.allocations enable row level security;
alter table cribwise_living.contributions enable row level security;
revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
