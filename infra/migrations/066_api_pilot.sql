begin;
-- Fixed dimensions only. No tokens, URL parameters, preferences or response bodies.
create table cribwise_api.health(
 hour_start timestamptz, sandbox boolean, product text, status integer,
 requests bigint not null default 1, elapsed_ms bigint not null, worst_ms integer not null,
 primary key(hour_start,sandbox,product,status)
);
create table cribwise_api.pilot(
 org uuid primary key references cribwise_api.clients on delete cascade,
 integrated boolean not null, minutes integer not null check(minutes between 0 and 525600),
 monthly_pence integer not null check(monthly_pence between 0 and 100000000),
 recorded_at timestamptz not null default now()
);
alter table cribwise_api.health enable row level security;
alter table cribwise_api.pilot enable row level security;
revoke all on cribwise_api.health,cribwise_api.pilot from public,anon,authenticated,service_role;
create function public.record_cribwise_api_health(p_sandbox boolean,p_product text,p_status integer,p_ms integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_product not in ('rents','properties','true-cost','locations','decisions','community')
   or p_ms not between 0 and 600000 or p_status not between 200 and 599 then raise exception 'Invalid metric'; end if;
 insert into cribwise_api.health as h values(date_trunc('hour',now()),p_sandbox,p_product,p_status,1,p_ms,p_ms)
 on conflict(hour_start,sandbox,product,status) do update set requests=h.requests+1,
   elapsed_ms=h.elapsed_ms+p_ms,worst_ms=greatest(h.worst_ms,p_ms);
end $$;
create function public.submit_cribwise_api_pilot(p_org uuid,p_integrated boolean,p_minutes integer,p_pence integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not cribwise_commerce.can_manage_organization(auth.uid(),p_org) then raise exception 'Unavailable'; end if;
 insert into cribwise_api.pilot values(p_org,p_integrated,p_minutes,p_pence,now())
 on conflict(org) do update set integrated=p_integrated,minutes=p_minutes,monthly_pence=p_pence,recorded_at=now();
end $$;
revoke all on function public.record_cribwise_api_health(boolean,text,integer,integer),
 public.submit_cribwise_api_pilot(uuid,boolean,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.record_cribwise_api_health(boolean,text,integer,integer) to service_role;
grant execute on function public.submit_cribwise_api_pilot(uuid,boolean,integer,integer) to authenticated;
-- Operators enter reconciled contract revenue and measured costs in GBP pence.
create table cribwise_api.pilot_costs(
 org uuid references cribwise_api.clients,
 period_start date check(extract(day from period_start)=1),
 base_revenue_minor bigint not null check(base_revenue_minor>=0),
 provider_minor bigint not null check(provider_minor>=0),
 infrastructure_minor bigint not null check(infrastructure_minor>=0),
 support_minor bigint not null check(support_minor>=0),
 primary key(org,period_start)
);
alter table cribwise_api.pilot_costs enable row level security;
revoke all on cribwise_api.pilot_costs from public,anon,authenticated,service_role;
commit;
