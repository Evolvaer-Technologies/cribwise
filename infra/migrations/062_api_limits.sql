begin;
alter table cribwise_api.clients
  add column per_minute integer not null default 30 check(per_minute between 1 and 10000),
  add column concurrency integer not null default 2 check(concurrency between 1 and 100),
  add column monthly_requests integer not null default 1000 check(monthly_requests between 1 and 10000000);
create table cribwise_api.counters(
  org uuid primary key references cribwise_api.clients on delete cascade,
  minute_start timestamptz not null, minute_count integer not null,
  period_start date not null, period_count integer not null
);
alter table cribwise_api.counters enable row level security;
revoke all on cribwise_api.counters from public,anon,authenticated,service_role;

-- Called while holding the client lock. All credentials share a single budget.
create function cribwise_api.admit(client cribwise_api.clients, at_time timestamptz)
returns text language plpgsql set search_path='' as $$
declare
  counters cribwise_api.counters;
begin
  insert into cribwise_api.counters as c values(client.org,date_trunc('minute',at_time),1,
    date_trunc('month',at_time at time zone 'UTC')::date,1)
  on conflict(org) do update set minute_start=excluded.minute_start,period_start=excluded.period_start,
    minute_count=case when c.minute_start=excluded.minute_start then least(c.minute_count+1,10001) else 1 end,
    period_count=case when c.period_start=excluded.period_start then least(c.period_count+1,10000001) else 1 end
  returning * into counters;
  if counters.minute_count>client.per_minute then return 'rate_limited'; end if;
  if counters.period_count>client.monthly_requests then return 'quota_exceeded'; end if;
  return null;
end $$;
revoke all on function cribwise_api.admit(cribwise_api.clients,timestamptz) from public;
commit;
