begin;
alter table cribwise_api.clients
  add column list_weight integer not null default 2 check(list_weight between 1 and 10000),
  add column read_weight integer not null default 1 check(read_weight between 1 and 10000),
  add column included integer not null default 0 check(included between 0 and 100000000),
  add column overage_limit integer not null default 0 check(overage_limit between 0 and 100000000),
  add column overage_pence integer not null default 0 check(overage_pence between 0 and 1000000),
  add check(overage_limit=0 or overage_pence>0);

create table cribwise_api.meter(
  org uuid not null references cribwise_api.clients on delete restrict,
  request_id uuid not null,
  lease uuid unique not null default gen_random_uuid(),
  credential uuid not null references cribwise_api.credentials on delete restrict,
  operation text not null,
  started_at timestamptz not null,
  deadline timestamptz not null,
  period_start date not null,
  state text not null check(state in ('pending','failed','completed')),
  units integer not null, rate integer not null,
  excess integer not null default 0 check(excess between 0 and units),
  amount_pence bigint generated always as (excess::bigint*rate) stored,
  reference uuid, after_id uuid, page_size integer not null, projection_hash text not null,
  primary key(org,request_id)
);
create index api_active on cribwise_api.meter(org,deadline) where state='pending';
create table cribwise_api.balance(
  org uuid references cribwise_api.clients on delete restrict,
  period_start date, used integer not null default 0, allowance integer not null,
  primary key(org,period_start)
);
alter table cribwise_api.meter enable row level security;
alter table cribwise_api.balance enable row level security;
revoke all on cribwise_api.meter,cribwise_api.balance from public,anon,authenticated,service_role;

create function public.begin_cribwise_api_request(p_digest text,p_request uuid,p_reference uuid default null,p_after uuid default null,p_size integer default 10)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  k cribwise_api.credentials;
  c cribwise_api.clients;
  op text:=case when p_reference is null then 'rents:list' else 'rents:read' end;
  at_time timestamptz;
  month_start date;
  failure text;
  weight integer;
  reserved integer;
  result jsonb;
  hold uuid;
begin
  if p_request is null or p_size is null or p_size not between 1 and 20
    or (p_reference is not null and (p_size<>1 or p_after is not null))
    then return '{"error":"invalid_request"}'; end if;
  select * into k from cribwise_api.credentials where digest=p_digest and revoked_at is null;
  if not found then return '{"error":"unauthorized"}'; end if;
  select * into c from cribwise_api.clients where org=k.org for update;
  at_time:=clock_timestamp();
  if not found or not c.enabled or least(k.expires_at,c.expires_at)<=at_time
    or not exists(select from cribwise_commerce.organizations where id=c.org and disabled_at is null)
    then return '{"error":"unauthorized"}'; end if;
  failure:=cribwise_api.admit(c,at_time);
  if failure is not null then return jsonb_build_object('error',failure); end if;
  if not (op=any(k.scopes) and op=any(c.scopes)) then return '{"error":"forbidden"}'; end if;
  month_start:=date_trunc('month',at_time at time zone 'UTC')::date;
  update cribwise_api.meter set state='failed' where org=c.org and state='pending' and deadline<=at_time;
  if exists(select from cribwise_api.meter where org=c.org and request_id=p_request and state<>'failed')
    then return '{"error":"duplicate"}'; end if;
  if (select count(*) from cribwise_api.meter where org=c.org and state='pending')>=c.concurrency
    then return '{"error":"concurrency_limit"}'; end if;
  weight:=case when p_reference is null then c.list_weight else c.read_weight end;
  select coalesce(sum(units),0) into reserved from cribwise_api.meter
    where org=c.org and period_start=month_start and state='pending';
  insert into cribwise_api.balance(org,period_start,allowance) values(c.org,month_start,c.included)
    on conflict do nothing;
  if exists(select from cribwise_api.balance where org=c.org and period_start=month_start
    and used+reserved+weight>allowance+c.overage_limit) then return '{"error":"quota_exceeded"}'; end if;
  result:=cribwise_api.projection(p_reference,p_after,p_size);
  if p_reference is not null and result='[]' then return '{"error":"not_found"}'; end if;
  delete from cribwise_api.meter where org=c.org and request_id=p_request and state='failed';
  insert into cribwise_api.meter(org,request_id,credential,operation,started_at,deadline,period_start,
    state,units,rate,reference,after_id,page_size,projection_hash)
    values(c.org,p_request,k.id,op,at_time,at_time+interval '30 seconds',month_start,
      'pending',weight,c.overage_pence,p_reference,p_after,p_size,encode(public.digest(result::text,'sha256'),'hex')) returning lease into hold;
  return jsonb_build_object('lease',hold,'units',weight,'rows',result);
end $$;

create function public.finish_cribwise_api_request(p_lease uuid,p_success boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  m cribwise_api.meter;
  c cribwise_api.clients;
  billable integer;
begin
  select * into c from cribwise_api.clients where org=(select org from cribwise_api.meter where lease=p_lease) for update;
  select * into m from cribwise_api.meter where lease=p_lease for update;
  if not found then return false; end if;
  if m.state<>'pending' then return m.state='completed'; end if;
  if p_success is distinct from true or not c.enabled or c.expires_at<=clock_timestamp()
    or not m.operation=any(c.scopes)
    or not exists(select from cribwise_api.credentials k join cribwise_commerce.organizations o on o.id=k.org
      where k.id=m.credential and k.revoked_at is null and k.expires_at>clock_timestamp() and o.disabled_at is null)
    or m.projection_hash<>encode(public.digest(cribwise_api.projection(m.reference,m.after_id,m.page_size)::text,'sha256'),'hex')
    or m.deadline<=clock_timestamp() then
    update cribwise_api.meter set state='failed' where lease=p_lease;
    return false;
  end if;
  update cribwise_api.balance set used=used+m.units where org=c.org and period_start=m.period_start
    returning least(m.units,greatest(0,used-allowance)) into billable;
  update cribwise_api.meter set state='completed',excess=billable where lease=p_lease;
  return true;
end $$;
revoke all on function public.begin_cribwise_api_request(text,uuid,uuid,uuid,integer),
  public.finish_cribwise_api_request(uuid,boolean) from public,anon,authenticated;
grant execute on function public.begin_cribwise_api_request(text,uuid,uuid,uuid,integer),
  public.finish_cribwise_api_request(uuid,boolean) to service_role;
-- Expose only settled totals, never request identifiers, addresses or key material.
create index api_period_totals on cribwise_api.meter(org,period_start) where state='completed';
create function public.cribwise_api_usage(p_org uuid,p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  summary jsonb;
begin
  if not cribwise_commerce.can_manage_organization(auth.uid(),p_org)
    or p_month is null or extract(day from p_month)<>1 then raise exception 'Unavailable'; end if;
  select jsonb_build_object('month',b.period_start,'currency','GBP','allowance',b.allowance,
    'used',b.used,'requests',count(m.request_id),'overageUnits',coalesce(sum(m.excess),0),
    'overageMinor',coalesce(sum(m.amount_pence),0))
  into summary from cribwise_api.balance b
  left join cribwise_api.meter m on m.org=b.org and m.period_start=b.period_start and m.state='completed'
  where b.org=p_org and b.period_start=p_month group by b.org,b.period_start;
  return summary;
end $$;
revoke all on function public.cribwise_api_usage(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_api_usage(uuid,date) to authenticated;

commit;
