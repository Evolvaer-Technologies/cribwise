begin;
alter table cribwise_api.clients drop constraint clients_scopes_check,
  add constraint clients_scopes_check check(scopes<@array['rents:list','rents:read',
    'properties:read','true-cost:read','locations:read','decisions:read','community:read']);

-- Operators approve each additional product separately. No arbitrary JSON or free-text notes.
create table cribwise_api.publications(
  reference uuid references cribwise_api.observations on delete cascade,
  product text check(product in ('properties','locations','community')),
  source text not null references cribwise_api.sources,
  observed_at timestamptz not null,
  valid_until timestamptz not null check(valid_until>observed_at),
  approved_at timestamptz,
  bedrooms integer check(bedrooms between 1 and 1000),
  garden boolean,
  step_free boolean,
  station_walk_minutes integer check(station_walk_minutes between 0 and 1440),
  amenities_walk_minutes integer check(amenities_walk_minutes between 0 and 1440),
  -- Reviewed, disjoint counts of distinct consenting public contributors only.
  public_consent_verified boolean not null default false,
  quiet integer check(quiet between 0 and 10000000),
  noisy integer check(noisy between 0 and 10000000),
  primary key(reference,product)
);
alter table cribwise_api.publications enable row level security;
revoke all on cribwise_api.publications from public,anon,authenticated,service_role;

create function cribwise_api.product_projection(op text,ref uuid,cursor_id uuid,page_size integer)
returns jsonb language plpgsql volatile set search_path='' as $$
declare
  base jsonb:=cribwise_api.projection(ref,cursor_id,page_size);
  fields jsonb;
  kind text:=case when op='decisions:read' then 'properties' else split_part(op,':',1) end;
begin
  if op in ('rents:list','rents:read','true-cost:read') or base='[]' then return base; end if;
  select jsonb_build_object('facts',case kind
    when 'properties' then jsonb_build_object('bedrooms',p.bedrooms,'garden',p.garden)
    when 'locations' then jsonb_build_object('stepFree',p.step_free,'stationWalkMinutes',p.station_walk_minutes,
      'amenitiesWalkMinutes',p.amenities_walk_minutes)
    when 'community' then jsonb_build_object('quietPercent',10*round(10.0*p.quiet/(p.quiet+p.noisy)))
    end,'additional',jsonb_build_object('source',s.source,'observedAt',p.observed_at,
      'validUntil',least(s.valid_until,p.valid_until),'attribution',s.attribution,
      'retentionSeconds',s.retention_seconds,'display',s.display,'redistribution',s.redistribution,
      'commercialProcessing',s.commercial_processing))
  into fields from cribwise_api.publications p join cribwise_api.sources s on s.source=p.source
    join cribwise_api.observations o on o.reference=p.reference
    join public.cribwise_listings l on l.id=o.listing_id
    where p.reference=ref and p.product=kind and p.approved_at<=clock_timestamp()
      and p.observed_at<=p.approved_at and p.valid_until>clock_timestamp()
      and s.reviewed_at<=clock_timestamp() and s.valid_until>clock_timestamp()
      and s.display and s.commercial_processing and s.redistribution and s.attribution is not null
      and (kind<>'properties' or (p.source=l.source and p.bedrooms=l.beds and p.garden=l.garden))
      and (kind<>'locations' or num_nonnulls(p.step_free,p.station_walk_minutes,p.amenities_walk_minutes)>0)
      and (kind<>'community' or (p.public_consent_verified and p.quiet>=10 and p.noisy>=10));
  if fields is null then return '[]'; end if;
  return jsonb_build_array((base->0)||fields);
end $$;
revoke all on function cribwise_api.product_projection(text,uuid,uuid,integer) from public;

-- Freeze released community cohorts. Withdrawal is allowed, incremental revisions are not.
create function cribwise_api.freeze_cohort() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='DELETE' then
    if old.product='community' and old.approved_at is not null
      and exists(select from cribwise_api.observations where reference=old.reference)
      then raise exception 'Withdraw community approval by disabling consent'; end if;
    return old;
  end if;
  if old.product='community' and old.approved_at is not null and
    (new.product,new.reference,new.quiet,new.noisy,new.observed_at,new.source,new.approved_at)
      is distinct from (old.product,old.reference,old.quiet,old.noisy,old.observed_at,old.source,old.approved_at)
    then raise exception 'Replaceable community cohorts are unavailable'; end if;
  return new;
end $$;
revoke all on function cribwise_api.freeze_cohort() from public;
create trigger freeze_cohort before update or delete on cribwise_api.publications
  for each row execute function cribwise_api.freeze_cohort();

create or replace function public.issue_cribwise_api_key(p_org uuid,p_scopes text[],p_expiry timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  token text;
  key_id uuid;
  client cribwise_api.clients;
begin
  if not cribwise_business.has_role(p_org,array['owner']) then raise exception 'Unavailable'; end if;
  select * into client from cribwise_api.clients where org=p_org and enabled for update;
  if not found or p_expiry is null or p_expiry<=clock_timestamp() or p_expiry>client.expires_at
    or p_scopes is null or cardinality(p_scopes) not between 1 and 7
    or not p_scopes<@client.scopes or array_ndims(p_scopes)<>1
    or (select count(*) from cribwise_api.credentials where org=p_org and revoked_at is null
      and expires_at>clock_timestamp())>=10 then raise exception 'Unavailable'; end if;
  token:='kw_live_'||encode(public.gen_random_bytes(32),'hex');
  insert into cribwise_api.credentials(org,digest,scopes,expires_at)
    values(p_org,encode(public.digest(token,'sha256'),'hex'),p_scopes,p_expiry) returning id into key_id;
  insert into cribwise_business.audit_events(organization_id,actor_id,event) values(p_org,auth.uid(),'api.issue');
  return jsonb_build_object('id',key_id,'secret',token);
end $$;

create or replace function public.begin_cribwise_product_request(p_operation text,p_digest text,p_request uuid,p_reference uuid default null,p_after uuid default null,p_size integer default 10)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  k cribwise_api.credentials;
  c cribwise_api.clients;
  op text:=p_operation;
  at_time timestamptz;
  month_start date;
  failure text;
  weight integer;
  reserved integer;
  result jsonb;
  hold uuid;
begin
  if op is null or op not in ('rents:list','rents:read','properties:read','true-cost:read',
      'locations:read','decisions:read','community:read')
    or (op='rents:list')<>(p_reference is null) or p_request is null or p_size is null or p_size not between 1 and 20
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
  result:=cribwise_api.product_projection(op,p_reference,p_after,p_size);
  if p_reference is not null and result='[]' then return '{"error":"not_found"}'; end if;
  delete from cribwise_api.meter where org=c.org and request_id=p_request and state='failed';
  insert into cribwise_api.meter(org,request_id,credential,operation,started_at,deadline,period_start,
    state,units,rate,reference,after_id,page_size,projection_hash)
    values(c.org,p_request,k.id,op,at_time,at_time+interval '30 seconds',month_start,
      'pending',weight,c.overage_pence,p_reference,p_after,p_size,encode(public.digest(result::text,'sha256'),'hex')) returning lease into hold;
  return jsonb_build_object('lease',hold,'units',weight,'rows',result);
end $$;

create or replace function public.finish_cribwise_api_request(p_lease uuid,p_success boolean)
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
      where k.id=m.credential and m.operation=any(k.scopes) and k.revoked_at is null and k.expires_at>clock_timestamp() and o.disabled_at is null)
    or m.projection_hash<>encode(public.digest(cribwise_api.product_projection(m.operation,m.reference,m.after_id,m.page_size)::text,'sha256'),'hex')
    or m.deadline<=clock_timestamp() then
    update cribwise_api.meter set state='failed' where lease=p_lease;
    return false;
  end if;
  update cribwise_api.balance set used=used+m.units where org=c.org and period_start=m.period_start
    returning least(m.units,greatest(0,used-allowance)) into billable;
  update cribwise_api.meter set state='completed',excess=billable where lease=p_lease;
  return true;
end $$;

revoke all on function public.begin_cribwise_product_request(text,text,uuid,uuid,uuid,integer)
 from public,anon,authenticated;
grant execute on function public.begin_cribwise_product_request(text,text,uuid,uuid,uuid,integer) to service_role;

create or replace function public.begin_cribwise_api_request(p_digest text,p_request uuid,
  p_reference uuid default null,p_after uuid default null,p_size integer default 10)
returns jsonb language sql security definer set search_path='' as $$
  select public.begin_cribwise_product_request(case when p_reference is null then 'rents:list' else 'rents:read' end,
    p_digest,p_request,p_reference,p_after,p_size)
$$;
commit;
