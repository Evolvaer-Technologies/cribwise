begin;

create table cribwise_living.forecasts(
 id uuid primary key default gen_random_uuid(),
 home uuid not null references cribwise_living.homes on delete cascade,
 label text not null check(length(btrim(label)) between 1 and 100),
 version text not null check(length(btrim(version)) between 1 and 80),
 predicted bigint not null check(predicted between 0 and 9007199254740991),
 low bigint, high bigint,
 observed_at timestamptz not null,
 snapshot uuid,
 unique(home,snapshot),
 unique(home,id),
 check((low is null and high is null) or (low is not null and high is not null
   and low between 0 and predicted and high between predicted and 9007199254740991))
);
create table cribwise_living.evaluations(
 id uuid primary key default gen_random_uuid(),
 home uuid not null, forecast uuid not null, month date not null,
 actual bigint not null check(actual between 0 and 9007199254740991),
 confirmed_at timestamptz not null default now(),
 foreign key(home,forecast) references cribwise_living.forecasts(home,id) on delete cascade,
 unique(forecast,month)
);

create function public.save_cribwise_home_forecast(p_home uuid,p_label text,p_snapshot uuid default null,
 p_prediction bigint default null,p_low bigint default null,p_high bigint default null,p_version text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 perform cribwise_living.require_owner(p_home);
 if p_snapshot is not null then
   insert into cribwise_living.forecasts(home,label,version,predicted,low,high,observed_at,snapshot)
   select p_home,btrim(p_label),calculation_version,monthly_total_minor,
     case when cost_inputs->>'lowMinor' ~ '^[0-9]{1,16}$' then (cost_inputs->>'lowMinor')::bigint end,
     case when cost_inputs->>'highMinor' ~ '^[0-9]{1,16}$' then (cost_inputs->>'highMinor')::bigint end,
     greatest(created_at,observed_at),id
   from cribwise_monitoring.financial_snapshots where id=p_snapshot and owner_id=cribwise_living.actor()
     and currency='GBP' and observed_at<=now() returning id into result;
   if not found then raise exception 'Snapshot unavailable'; end if;
 else
   if p_version is distinct from 'true-cost-v1' then raise exception 'Unknown calculation version'; end if;
   insert into cribwise_living.forecasts(home,label,version,predicted,low,high,observed_at)
     values(p_home,btrim(p_label),p_version,p_prediction,p_low,p_high,clock_timestamp()) returning id into result;
 end if;
 return result;
end $$;
revoke all on function public.save_cribwise_home_forecast(uuid,text,uuid,bigint,bigint,bigint,text) from public,anon,authenticated,service_role;
grant execute on function public.save_cribwise_home_forecast(uuid,text,uuid,bigint,bigint,bigint,text) to authenticated;

create function public.evaluate_cribwise_home_cost(p_home uuid,p_forecast uuid,p_month date,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare amount numeric; result uuid;
begin
 perform cribwise_living.require_owner(p_home);
 if p_confirm is distinct from true or p_month is null or extract(day from p_month)<>1
   or p_month>=date_trunc('month',now() at time zone 'UTC')::date
   or not exists(select from cribwise_living.forecasts f join cribwise_living.homes h on h.id=f.home
     where f.id=p_forecast and f.home=p_home and f.observed_at<p_month::timestamp at time zone 'UTC'
       and h.starts<=p_month and (h.ends is null or h.ends>=(p_month+interval '1 month - 1 day')::date))
   then raise exception 'Select a prior forecast and complete tenancy month'; end if;
 select sum(s.amount) into amount from cribwise_living.expenses e join cribwise_living.series s on s.id=e.series
   where e.home=p_home and e.due>=p_month and e.due<p_month+interval '1 month';
 if amount is null then raise exception 'No recorded expenses'; end if;
 insert into cribwise_living.evaluations(home,forecast,month,actual) values(p_home,p_forecast,p_month,amount)
   returning id into result;
 return result;
end $$;
revoke all on function public.evaluate_cribwise_home_cost(uuid,uuid,date,boolean) from public,anon,authenticated,service_role;
grant execute on function public.evaluate_cribwise_home_cost(uuid,uuid,date,boolean) to authenticated;

create function public.cribwise_home_history(p_home uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform cribwise_living.require_owner(p_home,false);
 return jsonb_build_object(
   'available',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
     select id,calculation_version as version,monthly_total_minor as predicted,observed_at as observed
     from cribwise_monitoring.financial_snapshots where owner_id=cribwise_living.actor() and currency='GBP'
       and observed_at<=now() and not exists(select from cribwise_living.forecasts f where f.home=p_home
         and f.snapshot=financial_snapshots.id)
     order by observed_at desc limit 100) x),
   'forecasts',(select coalesce(jsonb_agg(to_jsonb(f)-'home'-'snapshot' order by f.observed_at desc),'[]')
     from cribwise_living.forecasts f where f.home=p_home),
   'evaluations',(select coalesce(jsonb_agg(to_jsonb(e)-'home' order by e.month desc),'[]')
     from cribwise_living.evaluations e where e.home=p_home),
   'plus',public.check_cribwise_capability('living.plus',null));
end $$;
revoke all on function public.cribwise_home_history(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_home_history(uuid) to authenticated;

create function public.delete_cribwise_home_result(p_home uuid,p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform cribwise_living.require_owner(p_home,false);
 delete from cribwise_living.evaluations where home=p_home and id=p_id;
 if not found then delete from cribwise_living.forecasts where home=p_home and id=p_id; end if;
 if not found then raise exception 'Record unavailable'; end if;
end $$;
revoke all on function public.delete_cribwise_home_result(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_cribwise_home_result(uuid,uuid) to authenticated;

create function public.cribwise_living_plus(p_home uuid,p_until date)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform cribwise_living.require_owner(p_home,false);
 if not public.check_cribwise_capability('living.plus',null) or p_until is null
   or not isfinite(p_until) or extract(day from p_until)<>1 then raise exception 'Living Plus unavailable'; end if;
 return (select jsonb_agg(jsonb_build_object('month',month::date,'total',amount,'utilities',utilities) order by month)
 from generate_series(p_until::timestamp-interval '11 months',p_until::timestamp,interval '1 month') month
 cross join lateral (
   select sum(s.amount) as amount,sum(s.amount) filter(where s.category='utility') as utilities
   from cribwise_living.expenses e join cribwise_living.series s on s.id=e.series
   where e.home=p_home and e.due>=month and e.due<month+interval '1 month') totals);
end $$;
revoke all on function public.cribwise_living_plus(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_living_plus(uuid,date) to authenticated;

alter table cribwise_living.forecasts enable row level security;
alter table cribwise_living.evaluations enable row level security;
revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
