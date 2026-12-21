begin;

create table cribwise_living.utilities(
 expense uuid primary key references cribwise_living.expenses on delete cascade,
 utility text not null check(utility in ('electricity','gas','water')),
 starts date not null check(starts between '1900-01-01' and '2200-12-31'),
 ends date not null check(ends>=starts and ends<=starts+730),
 quantity numeric not null check(quantity between 0 and 999999999 and scale(quantity)<=6),
 unit text not null,
 provenance text not null check(provenance in ('bill','meter','estimate')),
 recorded_at timestamptz not null default clock_timestamp(),
 check((utility='electricity' and unit='kWh') or (utility='gas' and unit in ('kWh','m3'))
   or (utility='water' and unit in ('litres','m3')))
);
create function public.record_cribwise_home_utility(p_expense uuid,p_utility text,p_start date,p_end date,
 p_quantity text,p_unit text,p_source text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_quantity is null or p_quantity !~ '^[0-9]{1,9}(\.[0-9]{1,6})?$'
   or not exists(select from cribwise_living.expenses e join cribwise_living.series s on s.id=e.series
     join cribwise_living.homes h on h.id=e.home where e.id=p_expense and s.category='utility'
     and h.owner_id=cribwise_living.actor()) then raise exception 'Utility record unavailable'; end if;
 insert into cribwise_living.utilities(expense,utility,starts,ends,quantity,unit,provenance)
 values(p_expense,p_utility,p_start,p_end,p_quantity::numeric,p_unit,p_source);
end $$;
revoke all on function public.record_cribwise_home_utility(uuid,text,date,date,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.record_cribwise_home_utility(uuid,text,date,date,text,text,text) to authenticated;

create function public.list_cribwise_home_expenses(p_home uuid,p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=cribwise_living.actor(); manager boolean;
begin
 select h.owner_id=who into manager from cribwise_living.homes h join cribwise_living.members m on m.home=h.id
 where h.id=p_home and m.account=who and m.removed_at is null;
 if not found or p_month is null or not isfinite(p_month) or extract(day from p_month)<>1
   then raise exception 'Expenses unavailable'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'series',s.id,'label',s.label,'category',s.category,'amountMinor',s.amount,
    'due',e.due,'frequency',s.frequency,'until',s.last_due,
    'observation',case when manager and u.expense is not null then jsonb_build_object(
      'utility',u.utility,'start',u.starts,'end',u.ends,'quantity',u.quantity::text,'unit',u.unit,
      'source',u.provenance,'recordedAt',u.recorded_at) end,
    'shares',(select jsonb_agg(jsonb_build_object('id',a.id,'memberId',m.id,'name',m.nickname,
      'amountMinor',a.amount,'accepted',a.accepted_at is not null,
      'contributions',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'amountMinor',c.amount,
        'recordedAt',c.recorded_at) order by c.recorded_at),'[]') from cribwise_living.contributions c
        where c.allocation=a.id)) order by m.id)
      from cribwise_living.allocations a join cribwise_living.members m on m.id=a.member
      where a.expense=e.id and (manager or m.account=who)))
    order by e.due,e.id),'[]') from cribwise_living.expenses e join cribwise_living.series s on s.id=e.series
    left join cribwise_living.utilities u on u.expense=e.id
    where e.home=p_home and e.due>=p_month and e.due<p_month+interval '1 month'
    and (manager or exists(select from cribwise_living.allocations a join cribwise_living.members m on m.id=a.member
      where a.expense=e.id and m.account=who and m.removed_at is null)));
end $$;
revoke all on function public.list_cribwise_home_expenses(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.list_cribwise_home_expenses(uuid,date) to authenticated;

alter table cribwise_living.utilities enable row level security;
revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
