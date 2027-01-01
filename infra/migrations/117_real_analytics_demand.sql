begin;

alter table cribwise_analytics.events
  add column if not exists event_version integer not null default 1
    check(event_version between 1 and 100),
  add column if not exists conversion_path text[] not null default array[]::text[]
    check(cardinality(conversion_path)<=20),
  add column if not exists attribution_window_ends_at timestamptz;

create index if not exists cribwise_analytics_event_window
  on cribwise_analytics.events(occurred_at,account_id,event_name);

create table private.cribwise_analytics_query_limits (
  account_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  query_count integer not null default 0 check(query_count between 0 and 100),
  restricted_until timestamptz,
  updated_at timestamptz not null default clock_timestamp()
);
alter table private.cribwise_analytics_query_limits enable row level security;
revoke all on private.cribwise_analytics_query_limits from public,anon,authenticated,service_role;

create or replace function private.aggregate_cribwise_professional_analytics()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  aggregate_category text:='portfolio';
  existing_id uuid;
  unique_total integer;
  status_category text;
begin
  select s.category into status_category
  from public.cribwise_property_statuses s where s.id=new.status_id;
  aggregate_category:=coalesce(status_category,'portfolio');

  select count(distinct e.account_id) into unique_total
  from cribwise_analytics.events e
  where e.event_name=new.event_name
    and e.occurred_at::date=new.occurred_at::date
    and e.listing_id is not distinct from new.listing_id
    and e.property_id is not distinct from new.property_id
    and e.status_id is not distinct from new.status_id;

  select a.id into existing_id
  from public.cribwise_professional_analytics_daily a
  where a.account_id=new.account_id
    and a.day=new.occurred_at::date
    and a.category=aggregate_category
    and a.event_name=new.event_name
    and a.listing_id is not distinct from new.listing_id
    and a.property_id is not distinct from new.property_id
    and a.status_id is not distinct from new.status_id
  for update;

  if found then
    update public.cribwise_professional_analytics_daily
      set event_total=event_total+1,
        distinct_dedupe_total=unique_total,
        suppressed=(event_total+1)<10,
        updated_at=clock_timestamp()
      where id=existing_id;
  else
    insert into public.cribwise_professional_analytics_daily(
      account_id,day,listing_id,property_id,status_id,category,event_name,
      event_total,distinct_dedupe_total,suppressed
    ) values(
      new.account_id,new.occurred_at::date,new.listing_id,new.property_id,new.status_id,
      aggregate_category,new.event_name,1,unique_total,unique_total<10
    );
  end if;
  return new;
end $$;

create or replace function public.cribwise_record_professional_analytics_event(p_event jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  event_id uuid:=nullif(p_event->>'id','')::uuid;
  target_listing_id uuid:=nullif(p_event->>'listingId','')::uuid;
  target_property_id uuid:=nullif(p_event->>'propertyId','')::uuid;
  target_status_id uuid:=nullif(p_event->>'statusId','')::uuid;
  event_name text:=p_event->>'name';
  event_version integer:=coalesce(nullif(p_event->>'version','')::integer,1);
  target_dedupe_key text:=btrim(p_event->>'dedupeKey');
  occurred_at timestamptz:=coalesce(nullif(p_event->>'occurredAt','')::timestamptz,clock_timestamp());
  existing_id uuid;
  allowed_fields text[]:=array[
    'version','id','name','listingId','propertyId','statusId','occurredAt','dedupeKey','conversionPath','attributionWindowEndsAt'
  ];
begin
  if who is null then raise exception 'Sign in required'; end if;
  if event_id is null or event_name is null or event_version<>1
    or length(target_dedupe_key) not between 1 and 240
    or jsonb_typeof(p_event)<> 'object'
  then raise exception 'Invalid analytics event'; end if;
  if p_event - allowed_fields <> '{}'::jsonb then raise exception 'Invalid analytics fields'; end if;
  if event_name not in (
    'feed_exposure','qualified_status_view','media_completion','property_details',
    'save','comparison','group_share','enquiry','viewing_request','publication','withdrawal','expiration'
  ) then raise exception 'Invalid analytics event'; end if;
  if occurred_at>clock_timestamp()+interval '5 minutes' or occurred_at<clock_timestamp()-interval '366 days'
  then raise exception 'Invalid analytics timestamp'; end if;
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
  if coalesce(jsonb_array_length(p_event->'conversionPath'),0)>20
  then raise exception 'Invalid conversion path'; end if;

  select id into existing_id from cribwise_analytics.events
    where account_id=who and dedupe_key=target_dedupe_key;
  if found then return existing_id; end if;
  insert into cribwise_analytics.events(
    id,account_id,listing_id,property_id,status_id,event_name,dedupe_key,occurred_at,
    event_version,conversion_path,attribution_window_ends_at
  ) values(
    event_id,who,target_listing_id,target_property_id,target_status_id,event_name,target_dedupe_key,occurred_at,
    event_version,
    coalesce(array(select jsonb_array_elements_text(p_event->'conversionPath')),array[]::text[]),
    nullif(p_event->>'attributionWindowEndsAt','')::timestamptz
  );
  return event_id;
end $$;

create function public.cribwise_demand_intelligence(
  p_from date,p_to date
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  now_t timestamptz:=clock_timestamp();
  intent_count integer:=0;
  unique_users integer:=0;
  result jsonb;
  limit_row private.cribwise_analytics_query_limits;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if not exists(
    select 1 from kw_community.contributor_roles r
    where r.account=who and r.role in ('landlord','agent') and r.verification_status='verified'
  ) then raise exception 'Verified professional role required'; end if;
  if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366
  then raise exception 'Invalid demand range'; end if;

  select * into limit_row
  from private.cribwise_analytics_query_limits
  where account_id=who for update;
  if found then
    if limit_row.restricted_until is not null and limit_row.restricted_until>now_t
    then raise exception 'Demand query restricted';
    end if;
    if limit_row.window_start<now_t-interval '1 hour' then
      update private.cribwise_analytics_query_limits
        set window_start=now_t,query_count=1,restricted_until=null,updated_at=now_t
        where account_id=who;
    elsif limit_row.query_count>=30 then
      update private.cribwise_analytics_query_limits
        set restricted_until=now_t+interval '1 hour',updated_at=now_t
        where account_id=who;
      raise exception 'Demand query restricted';
    else
      update private.cribwise_analytics_query_limits
        set query_count=query_count+1,updated_at=now_t
        where account_id=who;
    end if;
  else
    insert into private.cribwise_analytics_query_limits(account_id,window_start,query_count)
    values(who,now_t,1);
  end if;

  select count(*),count(distinct i.account_id)
  into intent_count,unique_users
  from public.cribwise_housing_intents i
  where i.state='active'
    and i.updated_at::date between p_from and p_to;

  if intent_count<10 then
    return jsonb_build_object(
      'suppressed',true,'intentCount',0,'uniqueUsers',0,
      'minimumCohort',10,'dateRange',jsonb_build_object('from',p_from,'to',p_to),
      'freshness',now_t,'methodology','Kribwise platform demand from active housing intentions. Suppressed below minimum cohort.',
      'buckets','{}'::jsonb
    );
  end if;

  with eligible as (
    select i.account_id,i.location,i.requirements,i.budget,i.move_in
    from public.cribwise_housing_intents i
    where i.state='active' and i.updated_at::date between p_from and p_to
  ),
  geography as (
    select case
      when lower(coalesce(location->>'primary','')) like '%manchester%' then 'Manchester'
      when lower(coalesce(location->>'primary','')) like '%london%' then 'London'
      when lower(coalesce(location->>'primary','')) like '%birmingham%' then 'Birmingham'
      when lower(coalesce(location->>'primary','')) like '%leeds%' then 'Leeds'
      when lower(coalesce(location->>'primary','')) like '%bristol%' then 'Bristol'
      else 'Other registered area'
    end as label,count(*)::int as value,count(distinct account_id)::int as users
    from eligible group by 1
  ),
  bedrooms as (
    select case
      when coalesce((requirements->'bedrooms'->>'value')::int,0)<=1 then '1 bed'
      when (requirements->'bedrooms'->>'value')::int=2 then '2 beds'
      when (requirements->'bedrooms'->>'value')::int=3 then '3 beds'
      else '4+ beds'
    end as label,count(*)::int as value,count(distinct account_id)::int as users
    from eligible group by 1
  ),
  rent as (
    select case
      when (budget->>'rentMinor') is null then 'Unknown'
      when (budget->>'rentMinor')::numeric/100/4.333<125 then '£0-£125/wk'
      when (budget->>'rentMinor')::numeric/100/4.333<175 then '£126-£175/wk'
      when (budget->>'rentMinor')::numeric/100/4.333<225 then '£176-£225/wk'
      else '£226+/wk'
    end as label,count(*)::int as value,count(distinct account_id)::int as users
    from eligible group by 1
  )
  select jsonb_build_object(
    'suppressed',false,'intentCount',intent_count,'uniqueUsers',unique_users,
    'minimumCohort',10,'dateRange',jsonb_build_object('from',p_from,'to',p_to),
    'freshness',now_t,
    'methodology','Kribwise platform demand from eligible active housing intentions. Counts are deduplicated where shown; not whole-market demand.',
    'buckets',jsonb_build_object(
      'geography',(
        select jsonb_agg(jsonb_build_object('label',label,'value',case when users>=10 then value else 0 end,'suppressed',users<10))
        from geography
      ),
      'bedrooms',(
        select jsonb_agg(jsonb_build_object('label',label,'value',case when users>=10 then value else 0 end,'suppressed',users<10))
        from bedrooms
      ),
      'rentBands',(
        select jsonb_agg(jsonb_build_object('label',label,'value',case when users>=10 then value else 0 end,'suppressed',users<10))
        from rent
      )
    )
  ) into result;
  return result;
end $$;

create or replace function public.cribwise_professional_analytics_report(
  p_from date,p_to date,p_listing_id uuid default null,p_category text default null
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
  select jsonb_build_object(
    'from',p_from,'to',p_to,'listingId',p_listing_id,'category',p_category,
    'metrics',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'eventName',a.event_name,
        'total',case when sum(a.event_total)>=10 then sum(a.event_total) else null end,
        'unique',case when sum(a.distinct_dedupe_total)>=10 then sum(a.distinct_dedupe_total) else null end,
        'suppressed',sum(a.event_total)<10
      ) order by a.event_name),'[]'::jsonb)
      from public.cribwise_professional_analytics_daily a
      where a.account_id=who and a.day between p_from and p_to
        and (p_listing_id is null or a.listing_id=p_listing_id)
        and (p_category is null or a.category=p_category)
    ),
    'trend',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'date',d.day,'total',d.total,'unique',d.unique
      ) order by d.day),'[]'::jsonb)
      from (
        select a.day,sum(a.event_total) total,sum(a.distinct_dedupe_total) unique
        from public.cribwise_professional_analytics_daily a
        where a.account_id=who and a.day between p_from and p_to
          and (p_listing_id is null or a.listing_id=p_listing_id)
          and (p_category is null or a.category=p_category)
        group by a.day
      ) d
    )
  ) into result;
  return result;
end $$;

revoke all on function public.cribwise_demand_intelligence(date,date),
  public.cribwise_professional_analytics_report(date,date,uuid,text)
  from public,anon;
grant execute on function public.cribwise_demand_intelligence(date,date),
  public.cribwise_professional_analytics_report(date,date,uuid,text)
  to authenticated;

commit;
