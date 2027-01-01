begin;

create schema if not exists cribwise_analytics;
revoke all on schema cribwise_analytics from public,anon,authenticated,service_role;

create table cribwise_analytics.events (
  id uuid primary key,
  account_id uuid not null references auth.users(id) on delete cascade,
  listing_id uuid,
  property_id uuid,
  status_id uuid,
  foreign key(status_id) references public.cribwise_property_statuses(id) on delete cascade,
  event_name text not null check(event_name in (
    'feed_exposure','qualified_status_view','media_completion','property_details',
    'save','comparison','group_share','enquiry','viewing_request','publication','withdrawal','expiration'
  )),
  dedupe_key text not null check(length(dedupe_key) between 1 and 240),
  occurred_at timestamptz not null check(isfinite(occurred_at)),
  created_at timestamptz not null default clock_timestamp(),
  foreign key(listing_id) references public.cribwise_listings(id) on delete cascade,
  foreign key(property_id) references public.cribwise_properties(id) on delete cascade,
  unique(account_id,dedupe_key)
);
create index cribwise_analytics_event_listing on cribwise_analytics.events(listing_id,occurred_at desc);
create index cribwise_analytics_event_property on cribwise_analytics.events(property_id,occurred_at desc);
create index cribwise_analytics_event_account on cribwise_analytics.events(account_id,occurred_at desc);
alter table cribwise_analytics.events enable row level security;
revoke all on cribwise_analytics.events from public,anon,authenticated,service_role;

create table public.cribwise_professional_analytics_daily (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  listing_id uuid,
  property_id uuid,
  status_id uuid,
  category text not null check(category in (
    'portfolio','New availability','Property walkthrough','Price reduction','Viewing opportunity',
    'Renovation update','Property feature','Future availability','Local area highlight','General update'
  )),
  event_name text not null,
  event_total integer not null default 0 check(event_total>=0),
  distinct_dedupe_total integer not null default 0 check(distinct_dedupe_total>=0),
  suppressed boolean not null default false,
  updated_at timestamptz not null default clock_timestamp()
);
create unique index cribwise_professional_analytics_unique
  on public.cribwise_professional_analytics_daily(
    account_id,day,category,event_name,
    coalesce(listing_id,'00000000-0000-4000-8000-000000000000'),
    coalesce(property_id,'00000000-0000-4000-8000-000000000000'),
    coalesce(status_id,'00000000-0000-4000-8000-000000000000')
  );
create index cribwise_professional_analytics_account
  on public.cribwise_professional_analytics_daily(account_id,day desc);
create index cribwise_professional_analytics_property
  on public.cribwise_professional_analytics_daily(property_id,day desc) where property_id is not null;
alter table public.cribwise_professional_analytics_daily enable row level security;
revoke all on public.cribwise_professional_analytics_daily from public,anon,authenticated,service_role;
grant select on public.cribwise_professional_analytics_daily to authenticated;
create policy professional_analytics_owner_read
  on public.cribwise_professional_analytics_daily
  for select to authenticated using(account_id=(select auth.uid()));

create function private.aggregate_cribwise_professional_analytics()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  category text := 'portfolio';
  existing_id uuid;
begin
  select a.id into existing_id
  from public.cribwise_professional_analytics_daily a
  where a.account_id=new.account_id
    and a.day=new.occurred_at::date
    and a.category='portfolio'
    and a.event_name=new.event_name
    and a.listing_id is not distinct from new.listing_id
    and a.property_id is not distinct from new.property_id
    and a.status_id is not distinct from new.status_id
  for update;
  if found then
    update public.cribwise_professional_analytics_daily
      set event_total=event_total+1,
        distinct_dedupe_total=distinct_dedupe_total+1,
        suppressed=(event_total+1)<10,
        updated_at=clock_timestamp()
      where id=existing_id;
  else
    insert into public.cribwise_professional_analytics_daily(
      account_id,day,listing_id,property_id,status_id,category,event_name,
      event_total,distinct_dedupe_total,suppressed
    ) values(
      new.account_id,new.occurred_at::date,new.listing_id,new.property_id,new.status_id,
      category,new.event_name,1,1,false
    );
  end if;
  return new;
end $$;
revoke all on function private.aggregate_cribwise_professional_analytics()
  from public,anon,authenticated,service_role;
create trigger aggregate_cribwise_professional_analytics
after insert on cribwise_analytics.events
for each row execute function private.aggregate_cribwise_professional_analytics();

create function public.cribwise_record_professional_analytics_event(p_event jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  event_id uuid:=nullif(p_event->>'id','')::uuid;
  target_listing_id uuid:=nullif(p_event->>'listingId','')::uuid;
  target_property_id uuid:=nullif(p_event->>'propertyId','')::uuid;
  target_status_id uuid:=nullif(p_event->>'statusId','')::uuid;
  event_name text:=p_event->>'name';
  target_dedupe_key text:=btrim(p_event->>'dedupeKey');
  occurred_at timestamptz:=coalesce(nullif(p_event->>'occurredAt','')::timestamptz,clock_timestamp());
  existing_id uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if event_id is null or event_name is null or length(target_dedupe_key) not between 1 and 240
    or jsonb_typeof(p_event)<> 'object'
    then raise exception 'Invalid analytics event'; end if;
  if p_event - array['version','id','name','listingId','propertyId','statusId','occurredAt','dedupeKey']
    <> '{}'::jsonb then raise exception 'Invalid analytics fields'; end if;
  if event_name not in (
    'feed_exposure','qualified_status_view','media_completion','property_details',
    'save','comparison','group_share','enquiry','viewing_request','publication','withdrawal','expiration'
  ) then raise exception 'Invalid analytics event'; end if;
  if target_listing_id is not null and not exists(
    select 1 from kw_community.listing_contributor_claims c
    where c.account=who and c.listing_id=target_listing_id
      and c.status='verified' and c.authority_status='verified'
  ) then raise exception 'Professional portfolio unavailable'; end if;
  if target_property_id is not null and not exists(
    select 1 from public.cribwise_properties p where p.id=target_property_id
  ) then raise exception 'Property unavailable'; end if;
  if target_status_id is not null and not exists(
    select 1 from public.cribwise_property_statuses s
    where s.id=target_status_id and s.publisher_account=who
      and (target_listing_id is null or s.listing_id=target_listing_id)
  ) then raise exception 'Status unavailable'; end if;
  select id into existing_id from cribwise_analytics.events
    where account_id=who and dedupe_key=target_dedupe_key;
  if found then return existing_id; end if;
  insert into cribwise_analytics.events(
    id,account_id,listing_id,property_id,status_id,event_name,dedupe_key,occurred_at
  ) values(event_id,who,target_listing_id,target_property_id,target_status_id,event_name,target_dedupe_key,occurred_at);
  return event_id;
end $$;

create function public.cribwise_professional_analytics(
  p_from date,p_to date,p_listing_id uuid default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); result jsonb;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366
    then raise exception 'Invalid analytics range'; end if;
  if p_listing_id is not null and not exists(
    select 1 from kw_community.listing_contributor_claims c
    where c.account=who and c.listing_id=p_listing_id
      and c.status='verified' and c.authority_status='verified'
  ) then raise exception 'Professional portfolio unavailable'; end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'eventName',a.event_name,
      'total',case when sum(a.event_total)<10 then null else sum(a.event_total) end,
      'unique',case when sum(distinct_dedupe_total)<10 then null else sum(distinct_dedupe_total) end,
      'suppressed',sum(a.event_total)<10
    ) order by a.event_name
  ),'[]'::jsonb) into result
  from public.cribwise_professional_analytics_daily a
  where a.account_id=who and a.day between p_from and p_to
    and (p_listing_id is null or a.listing_id=p_listing_id);
  return result;
end $$;

revoke all on function public.cribwise_record_professional_analytics_event(jsonb),
  public.cribwise_professional_analytics(date,date,uuid)
  from public,anon;
grant execute on function public.cribwise_record_professional_analytics_event(jsonb),
  public.cribwise_professional_analytics(date,date,uuid) to authenticated;

commit;
