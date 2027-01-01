begin;

revoke all on public.cribwise_property_status_feed
  from public,anon,authenticated,service_role;
grant select on public.cribwise_property_status_feed
  to anon,authenticated,service_role;

create or replace view public.cribwise_property_status_feed as
select s.id,s.listing_id,s.property_id,s.category,s.detail,s.caption,s.tags,
  s.state,s.published_at,s.expires_at,s.moderation,s.reason,s.created_at
from public.cribwise_property_statuses s
where s.state='published'
  and s.moderation='clear'
  and s.published_at is not null
  and s.expires_at is not null
  and s.expires_at>clock_timestamp()
  and exists(select 1 from public.cribwise_listings l where l.id=s.listing_id and l.published)
  and exists(
    select 1
    from kw_community.listing_contributor_claims c
    join kw_community.contributor_roles r on r.account=c.account
    where c.listing_id=s.listing_id
      and c.status='verified'
      and c.authority_status='verified'
      and r.role in ('landlord','agent')
      and r.verification_status='verified'
  );

create or replace function public.save_cribwise_property_status_draft(
  p_status jsonb,p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  target_status_id uuid:=nullif(p_status->>'id','')::uuid;
  target_listing_id uuid:=nullif(p_status->>'listingId','')::uuid;
  existing_id uuid;
  existing public.cribwise_property_statuses;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if target_status_id is null or target_listing_id is null or p_idempotency_key is null
    or jsonb_typeof(p_status)<> 'object'
  then raise exception 'Invalid Pulse draft'; end if;
  perform from kw_community.contributor_roles r
    where r.account=who and r.role in ('landlord','agent') and r.verification_status='verified';
  if not found then raise exception 'Verified professional role required'; end if;
  if not exists(
    select 1 from kw_community.listing_contributor_claims c
    where c.account=who and c.listing_id=target_listing_id
      and c.status='verified' and c.authority_status='verified'
  ) then raise exception 'Active property authority required'; end if;

  select id into existing_id
  from public.cribwise_property_statuses
  where publisher_account=who and idempotency_key=p_idempotency_key;
  if found then return existing_id; end if;

  select * into existing
  from public.cribwise_property_statuses
  where id=target_status_id;
  if found then
    if existing.publisher_account<>who
      or existing.listing_id<>target_listing_id
      or existing.state not in ('draft','failed')
      or existing.moderation='restricted'
    then raise exception 'Status cannot be modified'; end if;
  end if;

  insert into public.cribwise_property_statuses(
    id,publisher_account,listing_id,property_id,idempotency_key,category,detail,caption,tags,
    state,change_kind,proposed_price_minor,proposed_availability_date,change_confirmed
  ) values(
    target_status_id,who,target_listing_id,nullif(p_status->>'propertyId','')::uuid,p_idempotency_key,
    coalesce(p_status->>'category','General update'),coalesce(p_status->>'detail',''),
    coalesce(p_status->>'caption',''),coalesce(p_status->>'tags',''),'draft',
    coalesce(p_status->>'changeKind','temporary'),
    nullif(p_status->>'proposedPriceMinor','')::bigint,
    nullif(p_status->>'proposedAvailabilityDate','')::date,
    coalesce((p_status->>'changeConfirmed')::boolean,false)
  ) on conflict(id) do update set
    category=excluded.category,detail=excluded.detail,caption=excluded.caption,tags=excluded.tags,
    change_kind=excluded.change_kind,proposed_price_minor=excluded.proposed_price_minor,
    proposed_availability_date=excluded.proposed_availability_date,
    change_confirmed=excluded.change_confirmed
    where cribwise_property_statuses.publisher_account=who
      and cribwise_property_statuses.listing_id=target_listing_id
      and cribwise_property_statuses.state in ('draft','failed')
      and cribwise_property_statuses.moderation<>'restricted';
  if not found then raise exception 'Status cannot be modified'; end if;
  return target_status_id;
end $$;

create or replace function public.prepare_cribwise_pulse_media(
  p_status_id uuid,p_media_id uuid,p_kind text,p_alt text,p_overlay text,
  p_mime text,p_size integer,p_zoom numeric,p_x numeric,p_y numeric,p_muted boolean,
  p_duration numeric default null,p_start numeric default null,
  p_end numeric default null,p_poster numeric default null,p_is_cover boolean default false
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  status public.cribwise_property_statuses;
  object_key text;
begin
  if who is null then raise exception 'Sign in required'; end if;
  select * into status
  from public.cribwise_property_statuses
  where id=p_status_id and publisher_account=who for update;
  if not found or status.state not in ('draft','failed') or status.moderation='restricted'
  then raise exception 'Status unavailable for media upload'; end if;
  if exists(
    select 1 from public.cribwise_property_status_media
    where id=p_media_id and status_id<>p_status_id
  ) then raise exception 'Media belongs to another status'; end if;
  object_key:=who::text||'/'||p_status_id::text||'/'||p_media_id::text;
  insert into public.cribwise_property_status_media(
    id,status_id,sort_order,kind,object_key,alt_text,overlay,zoom,x,y,duration_seconds,
    start_seconds,end_seconds,poster_seconds,muted,is_cover,mime_type,size_bytes,
    upload_state,processing_state
  ) values(
    p_media_id,p_status_id,
    coalesce((select max(sort_order)+1 from public.cribwise_property_status_media where status_id=p_status_id),0),
    p_kind,object_key,p_alt,coalesce(p_overlay,''),coalesce(p_zoom,1),coalesce(p_x,50),coalesce(p_y,50),
    p_duration,p_start,p_end,p_poster,coalesce(p_muted,true),p_is_cover,
    lower(coalesce(p_mime,'')),p_size,'requested','pending'
  ) on conflict(id) do update set
    kind=excluded.kind,object_key=excluded.object_key,alt_text=excluded.alt_text,
    overlay=excluded.overlay,zoom=excluded.zoom,x=excluded.x,y=excluded.y,
    duration_seconds=excluded.duration_seconds,start_seconds=excluded.start_seconds,
    end_seconds=excluded.end_seconds,poster_seconds=excluded.poster_seconds,
    muted=excluded.muted,is_cover=excluded.is_cover,mime_type=excluded.mime_type,
    size_bytes=excluded.size_bytes,upload_state='requested',processing_state='pending'
    where cribwise_property_status_media.status_id=p_status_id;
  if not found then raise exception 'Media cannot be modified'; end if;
  if p_is_cover then
    update public.cribwise_property_status_media
      set is_cover=false where status_id=p_status_id and id<>p_media_id;
  end if;
  return jsonb_build_object('objectKey',object_key,'bucket','pulse-status-media','statusId',p_status_id,'mediaId',p_media_id);
end $$;

create or replace function public.cribwise_publish_property_status(
  p_status jsonb,p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  target_status_id uuid:=nullif(p_status->>'id','')::uuid;
  target_listing_id uuid:=nullif(p_status->>'listingId','')::uuid;
  existing_id uuid;
  status public.cribwise_property_statuses;
begin
  if who is null then raise exception 'Sign in required'; end if;
  select * into status
  from public.cribwise_property_statuses
  where id=target_status_id and publisher_account=who;
  if not found then raise exception 'Status unavailable'; end if;
  if status.listing_id<>target_listing_id
    or status.state not in ('draft','failed')
    or status.moderation='restricted'
  then raise exception 'Status cannot be published'; end if;
  perform from kw_community.contributor_roles r
    where r.account=who and r.role in ('landlord','agent') and r.verification_status='verified';
  if not found then raise exception 'Verified professional role required'; end if;
  if not exists(
    select 1 from kw_community.listing_contributor_claims c
    where c.account=who and c.listing_id=target_listing_id
      and c.status='verified' and c.authority_status='verified'
  ) then raise exception 'Active property authority required'; end if;
  if not exists(select 1 from public.cribwise_property_status_media m
    where m.status_id=target_status_id)
    or exists(select 1 from public.cribwise_property_status_media m
      where m.status_id=target_status_id and m.upload_state<>'processed')
    or (select count(*) from public.cribwise_property_status_media m
      where m.status_id=target_status_id and m.is_cover)<>1
  then raise exception 'Pulse media must finish processing'; end if;
  select id into existing_id
  from public.cribwise_property_statuses
  where publisher_account=who and idempotency_key=p_idempotency_key;
  if found then return existing_id; end if;

  update public.cribwise_property_statuses s
  set state='processing',idempotency_key=p_idempotency_key
  where s.id=target_status_id
    and s.publisher_account=who
    and s.listing_id=target_listing_id
    and s.state in ('draft','failed')
    and s.moderation<>'restricted';
  if not found then raise exception 'Status cannot be published'; end if;
  return target_status_id;
end $$;

drop function if exists public.cribwise_pulse_discovery(uuid,text,uuid,integer,text[]);
create or replace function public.cribwise_pulse_discovery(
  p_intention_id uuid default null,
  p_filter text default 'for-you',
  p_cursor uuid default null,
  p_limit integer default 12,
  p_saved_ids text[] default '{}'::text[]
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid:=auth.uid(); result jsonb;
begin
  if p_filter not in ('for-you','saved','price','availability','viewing') then
    raise exception 'Invalid Pulse filter';
  end if;
  if p_limit not between 1 and 50 then raise exception 'Invalid Pulse limit'; end if;

  with active_intents as (
    select i.*
    from public.cribwise_housing_intents i
    where who is not null
      and i.account_id=who
      and i.state='active'
      and (p_intention_id is null or i.id=p_intention_id)
  ),
  candidates as (
    select l.id as listing_id,l.area,l.rent,l.beds,l.garden,
      s.id as status_id,s.category,s.detail,s.caption,s.tags,s.published_at,s.expires_at,
      ai.id as intention_id,ai.name as intention_name,ai.location,ai.budget,ai.requirements,
      exists(select 1 from public.cribwise_pulse_seen ps
        where ps.account_id=who and ps.status_id=s.id) as seen
    from public.cribwise_listings l
    join public.cribwise_property_statuses s on s.listing_id=l.id
    left join active_intents ai on true
    where l.published
      and s.state='published'
      and s.moderation='clear'
      and s.published_at is not null
      and s.expires_at>clock_timestamp()
      and (p_filter<>'price' or s.category='Price reduction')
      and (p_filter<>'availability' or s.category in ('New availability','Future availability'))
      and (p_filter<>'viewing' or s.category='Viewing opportunity')
      and (p_filter<>'saved' or (
        l.id::text=any(p_saved_ids)
        or (who is not null and exists(
          select 1 from public.cribwise_library lib
          where lib.user_id=who and lib.kind='house' and lib.item_id=l.id::text
        ))
      ))
  ),
  grouped as (
    select c.listing_id,
      jsonb_agg(jsonb_build_object(
        'id',c.status_id,'listingId',c.listing_id,'propertyId',null,
        'state','active','category',c.category,'detail',c.detail,'caption',c.caption,'tags',c.tags,
        'publishedAt',c.published_at,'expiresAt',c.expires_at,
        'publisher',jsonb_build_object(
          'id','verified-professional','label','Verified professional',
          'role','agent','verification','verified'
        ),
        'media','[]'::jsonb,'synthetic',false
      ) order by c.published_at desc) as statuses,
      max(c.published_at) updated_at,      bool_or(c.seen) seen,
      max(c.intention_id::text) intention_id,
      max(c.intention_name) intention_name
    from candidates c
    group by c.listing_id
  ),
  eligible as (
    select g.*,
      case when g.intention_id is null then
        jsonb_build_object(
          'intentionId',null,'intentionName',null,
          'matched',jsonb_build_array('Public discovery'),
          'preferred','[]'::jsonb,'unmatched','[]'::jsonb,
          'unknown','["Housing intention not selected"]'::jsonb,
          'budget','unknown','location','unknown','availability','suitable','commute','unknown'
        )
      else jsonb_build_object(
        'intentionId',g.intention_id,'intentionName',coalesce(g.intention_name,'Housing intention'),
        'matched',jsonb_build_array('Public discovery'),
        'preferred','[]'::jsonb,'unmatched','[]'::jsonb,
        'unknown','[]'::jsonb,'budget','suitable','location','suitable',
        'availability','suitable','commute','unknown'
      )
      end explanation
    from grouped g
  ),
  paged as (
    select e.* from eligible e
    where p_cursor is null or e.listing_id>p_cursor
    order by e.seen asc,e.updated_at desc,e.listing_id
    limit p_limit+1
  )
  select jsonb_build_object(
    'items',coalesce((
      select jsonb_agg(jsonb_build_object(
        'propertyKey',p.listing_id,'propertyId',null,'listingId',p.listing_id,
        'statuses',p.statuses,'explanation',p.explanation,
        'unseen',case when p.seen then 0 else jsonb_array_length(p.statuses) end,
        'updatedAt',p.updated_at
      ) order by p.seen asc,p.updated_at desc,p.listing_id)
      from (
        select * from paged order by seen asc,updated_at desc,listing_id limit p_limit
      ) p
   ),'[]'::jsonb),
    'nextCursor',(
      select listing_id::text
      from paged
      order by seen asc,updated_at desc,listing_id
      offset p_limit limit 1
    ),
    'explanation',jsonb_build_object('version','deterministic-v1','mode','deterministic')
  ) into result;
  return result;
end $$;

revoke all on function public.cribwise_pulse_discovery(uuid,text,uuid,integer,text[]) from public,anon;
grant execute on function public.cribwise_pulse_discovery(uuid,text,uuid,integer,text[]) to anon,authenticated;

create or replace function private.complete_cribwise_property_status_processing(p_status_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare status public.cribwise_property_statuses;
begin
  if session_user<> 'kw_backend_worker' then raise exception 'Worker unavailable'; end if;
  select * into status
  from public.cribwise_property_statuses
  where id=p_status_id for update;
  if not found then return 'lost'; end if;
  if status.state<>'processing'
    or status.moderation='restricted'
  then return 'lost'; end if;
  if exists(
    select 1 from public.cribwise_property_status_media m
    where m.status_id=p_status_id
      and (m.upload_state<>'processed' or m.processing_state<>'processed')
  ) then return 'pending'; end if;
  update public.cribwise_property_statuses
    set state=case when scheduled_at is not null and scheduled_at>clock_timestamp()
      then 'scheduled' else 'published' end,
      published_at=case when scheduled_at is null then clock_timestamp() else null end,
      processing_error=null
    where id=p_status_id
      and state='processing'
      and moderation='clear';
  if not found then return 'lost'; end if;
  return 'completed';
end $$;
revoke all on function private.complete_cribwise_property_status_processing(uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.complete_cribwise_property_status_processing(uuid)
  to kw_backend_worker;

create or replace function private.cribwise_outbox_claim(p_types text[],p_limit integer)
returns table(id uuid,aggregate_type text,aggregate_id uuid,event_type text,payload jsonb,
  attempts integer,lease_token uuid,lease_until timestamptz)
language plpgsql security definer set search_path='' as $$
declare expired record;
begin
  if session_user<> 'kw_backend_worker'
    or p_limit not between 1 and 20
    or coalesce(cardinality(p_types),0)<1
    or coalesce(cardinality(p_types),0)>20
  then raise exception 'Worker claim unavailable'; end if;
  perform pg_advisory_xact_lock(109,1);
  for expired in
    select e.id,e.lease_token
    from private.cribwise_outbox_events e
    where e.status='running' and e.lease_until<=clock_timestamp()
    for update
  loop
    update private.cribwise_outbox_events
      set status='retry',lease_token=null,lease_until=null,
        attempts=attempts+1,updated_at=clock_timestamp()
      where id=expired.id;
  end loop;
  return query
  with due as (
    select e.id
    from private.cribwise_outbox_events e
    where e.status in ('pending','retry')
      and e.scheduled_at<=statement_timestamp()
      and e.aggregate_type=any(p_types)
    order by e.scheduled_at,e.id
    limit p_limit
    for update skip locked
  )
  update private.cribwise_outbox_events e
    set status='running',attempts=e.attempts+1,
      lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '30 seconds',
      updated_at=clock_timestamp()
  from due
  where e.id=due.id
  returning e.id,e.aggregate_type,e.aggregate_id,e.event_type,e.payload,
    e.attempts,e.lease_token,e.lease_until;
end $$;
revoke all on function private.cribwise_outbox_claim(text[],integer)
  from public,anon,authenticated,service_role;
grant execute on function private.cribwise_outbox_claim(text[],integer)
  to kw_backend_worker;

create or replace function private.cribwise_outbox_settle(p_id uuid,p_token uuid,p_outcome text)
returns text language plpgsql security definer set search_path='' as $$
declare event private.cribwise_outbox_events;
begin
  if session_user<> 'kw_backend_worker'
    or p_outcome not in ('success','transient','permanent','lease_expired')
  then raise exception 'Worker settlement unavailable'; end if;
  select * into event
  from private.cribwise_outbox_events
  where id=p_id and lease_token=p_token and status='running'
  for update;
  if not found then return 'lost'; end if;
  if p_outcome='success' then
    update private.cribwise_outbox_events
      set status='succeeded',lease_token=null,lease_until=null,
        failure_code=null,updated_at=clock_timestamp()
      where id=p_id;
    return 'succeeded';
  end if;
  if p_outcome='permanent' or event.attempts>=event.max_attempts then
    update private.cribwise_outbox_events
      set status='failed',lease_token=null,lease_until=null,
        failure_code=p_outcome,updated_at=clock_timestamp()
      where id=p_id;
    return 'failed';
  end if;
  update private.cribwise_outbox_events
    set status='retry',lease_token=null,lease_until=null,
      failure_code=p_outcome,
      scheduled_at=clock_timestamp()+make_interval(
        secs=>least(3600,10*(1<<least(14,event.attempts-1)))
      ),
      updated_at=clock_timestamp()
    where id=p_id;
  return 'retry';
end $$;
revoke all on function private.cribwise_outbox_settle(uuid,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function private.cribwise_outbox_settle(uuid,uuid,text)
  to kw_backend_worker;

drop policy if exists housing_intents_owner_update on public.cribwise_housing_intents;
create policy housing_intents_owner_update on public.cribwise_housing_intents
  for update to authenticated
  using(account_id=(select auth.uid()))
  with check(
    account_id=(select auth.uid())
    and (group_id is null or exists(
      select 1 from public.cribwise_groups g
      where g.id=group_id and g.owner_id=(select auth.uid())
    ))
  );

create or replace function public.save_cribwise_property_event(
  p_listing_id uuid,p_property_id uuid,p_status_id uuid,p_kind text,
  p_provenance text,p_source text,p_observed_at timestamptz,p_payload jsonb,p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  event_id uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_listing_id is null or p_kind not in ('price','availability','renovation','listing','provenance','temporary','significant')
    or p_observed_at is null or jsonb_typeof(p_payload)<> 'object' or p_idempotency_key is null
  then raise exception 'Invalid property event'; end if;
  if p_provenance not in ('verified','publisher')
    or length(btrim(coalesce(p_source,''))) not between 1 and 160
  then raise exception 'Property event provenance must be publisher-verified'; end if;
  if not exists(
    select 1 from kw_community.listing_contributor_claims c
    join kw_community.contributor_roles r on r.account=c.account
    where c.account=who and c.listing_id=p_listing_id
      and c.status='verified' and c.authority_status='verified'
      and r.role in ('landlord','agent') and r.verification_status='verified'
  ) then raise exception 'Publisher authority required'; end if;
  if p_status_id is not null and not exists(
    select 1 from public.cribwise_property_statuses s
    where s.id=p_status_id and s.listing_id=p_listing_id and s.publisher_account=who
  ) then raise exception 'Property status unavailable'; end if;
  select id into event_id
  from public.cribwise_property_events
  where idempotency_key=p_idempotency_key;
  if found then return event_id; end if;
  insert into public.cribwise_property_events(
    listing_id,property_id,status_id,kind,provenance,source,observed_at,payload,idempotency_key
  ) values(
    p_listing_id,p_property_id,p_status_id,p_kind,p_provenance,p_source,p_observed_at,p_payload,p_idempotency_key
  ) returning id into event_id;
  return event_id;
end $$;

commit;
