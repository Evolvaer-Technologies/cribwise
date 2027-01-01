begin;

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
  if p_filter is null or p_filter not in ('for-you','saved','price','availability','viewing')
  then raise exception 'Invalid Pulse filter'; end if;
  if p_limit is null or cardinality(p_saved_ids)>500 or p_limit not between 1 and 50 then raise exception 'Invalid Pulse limit'; end if;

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
      s.id as status_id,s.property_id,s.category,s.detail,s.caption,s.tags,
      s.published_at,s.expires_at,r.role publisher_role,r.verification_status publisher_verification,
      array(select replace(k,'_',' ') from jsonb_object_keys(
        case when jsonb_typeof(ai.requirements)='object' then ai.requirements else '{}'::jsonb end
      ) k where k in ('parking','bills_included','step_free_access','pets_allowed','furnished')
        order by k) unresolved,
      coalesce(ai.preference_score,0) score,ai.id intention_id,ai.name intention_name,
      exists(select 1 from public.cribwise_pulse_seen ps
        where ps.account_id=who and ps.status_id=s.id) seen
    from public.cribwise_listings l
    join public.cribwise_property_statuses s on s.listing_id=l.id
    join kw_community.listing_contributor_claims c
      on c.account=s.publisher_account
      and c.listing_id=s.listing_id
      and c.status='verified'
      and c.authority_status='verified'
    join kw_community.contributor_roles r
      on r.account=c.account
      and r.role in ('landlord','agent')
      and r.verification_status='verified'
    left join lateral (
      select i.*,
        (case when i.requirements#>>'{garden,priority}'='Preferred'
          and i.requirements#>>'{garden,value}'=case when l.garden then 'Yes' else 'No' end
          then 1 else 0 end) +
        (case when i.requirements#>>'{bedrooms,priority}'='Preferred'
          and case when i.requirements#>>'{bedrooms,value}' ~ '^[0-9]{1,2}$'
            then l.beds >= (i.requirements#>>'{bedrooms,value}')::integer else false end
          then 1 else 0 end) as preference_score
      from active_intents i
      where (nullif(btrim(i.location->>'primary'),'') is null or exists (
        select from unnest(string_to_array(lower(l.area),',')) a
        where btrim(a)=lower(btrim(i.location->>'primary')) or exists (
          select from jsonb_array_elements_text(case when jsonb_typeof(i.location->'alternatives')='array'
            then i.location->'alternatives' else '[]'::jsonb end) alt
          where lower(btrim(alt))=btrim(a))))
      and (i.budget->>'limit' is distinct from 'Strict' or
        case when i.budget->>'rentMinor' ~ '^[0-9]{1,12}$' and i.budget->>'currency'='GBP'
          then round(l.rent::numeric*100*52/12) <= (i.budget->>'rentMinor')::numeric else false end)
      and (i.requirements#>>'{bedrooms,priority}' is distinct from 'Required' or
        case when i.requirements#>>'{bedrooms,value}' ~ '^[0-9]{1,2}$'
          then l.beds >= (i.requirements#>>'{bedrooms,value}')::integer else false end)
      and (i.requirements#>>'{garden,priority}' is distinct from 'Required' or
        i.requirements#>>'{garden,value}'=case when l.garden then 'Yes' else 'No' end)
      order by preference_score desc,i.id limit 1
    ) ai on true
    where l.published
      and (ai.id is not null or (p_intention_id is null and not exists(select from active_intents)))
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
        'id',c.status_id,'listingId',c.listing_id,'propertyId',c.property_id,
        'state','active','category',c.category,'detail',c.detail,'caption',c.caption,'tags',c.tags,
        'publishedAt',c.published_at,'expiresAt',c.expires_at,
        'publisher',jsonb_build_object(
          'id','verified-professional','label','Verified professional',
          'role',c.publisher_role,'verification',c.publisher_verification
        ),
        'media','[]'::jsonb,'synthetic',false
      ) order by c.published_at desc) statuses,
      max(c.published_at) updated_at,bool_or(c.seen) seen,
      max(c.intention_id::text) intention_id,
      max(c.unresolved) unresolved,max(c.score) score,max(c.intention_name) intention_name,
      max(c.property_id::text)::uuid property_id
    from candidates c
    group by c.listing_id
  ),
  eligible as (
    select g.*,
      jsonb_build_object(
        'intentionId',g.intention_id,'intentionName',coalesce(g.intention_name,'Housing intention'),
        'matched',jsonb_build_array('Verified property update'),
        'preferred','[]'::jsonb,'unmatched','[]'::jsonb,'unknown',to_jsonb(g.unresolved),
        'budget','unknown','location','unknown','availability','unknown','commute','unknown'
      ) explanation
    from grouped g
  ),
  ranked as (
    select e.*, row_number() over(order by e.seen,e.score desc,e.updated_at desc,e.listing_id) position
    from eligible e
  ),
  paged as (
    select * from ranked
    where p_cursor is null or position>(select position from ranked where listing_id=p_cursor)
    order by position
    limit p_limit+1
  )
  select jsonb_build_object(
    'items',coalesce((
      select jsonb_agg(jsonb_build_object(
        'propertyKey',p.listing_id,'propertyId',p.property_id,'listingId',p.listing_id,
        'statuses',p.statuses,'explanation',p.explanation,
        'unseen',case when p.seen then 0 else jsonb_array_length(p.statuses) end,
        'updatedAt',p.updated_at
      ) order by p.position)
      from (
        select * from paged
        order by position
        limit p_limit
      ) p
    ),'[]'::jsonb),
    'nextCursor',(
      select listing_id::text
      from paged where (select count(*) from paged)>p_limit
      order by position
      offset (p_limit-1) limit 1
    ),
    'explanation',jsonb_build_object('version','deterministic-v1','mode','deterministic')
  ) into result;
  return result;
end $$;

revoke all on function public.cribwise_pulse_discovery(uuid,text,uuid,integer,text[]) from public,anon;
grant execute on function public.cribwise_pulse_discovery(uuid,text,uuid,integer,text[]) to anon,authenticated;

create or replace function public.cribwise_publish_property_status(
  p_status jsonb,p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  target_status_id uuid:=nullif(p_status->>'id','')::uuid;
  target_listing_id uuid:=nullif(p_status->>'listingId','')::uuid;
  category text:=p_status->>'category';
  detail text:=btrim(p_status->>'detail');
  caption text:=btrim(p_status->>'caption');
  schedule_at timestamptz:=nullif(p_status->>'schedule','')::timestamptz;
  until_at timestamptz:=nullif(p_status->>'until','')::timestamptz;
  v_end timestamptz;
  v_start timestamptz;
  existing_id uuid;
  status public.cribwise_property_statuses;
  media_count integer;
  processed_count integer;
  cover_count integer;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if target_status_id is null or target_listing_id is null or p_idempotency_key is null
    or jsonb_typeof(p_status)<> 'object'
  then raise exception 'Invalid Pulse status'; end if;

  perform from kw_community.contributor_roles where account=who for update;
  perform from public.cribwise_listings where id=target_listing_id and published for share;
  if not found then raise exception 'Listing unavailable'; end if;
  select id into existing_id
  from public.cribwise_property_statuses
  where publisher_account=who and idempotency_key=p_idempotency_key;
  if found then
    if existing_id<>target_status_id or not exists (
      select from public.cribwise_property_statuses where id=existing_id
        and listing_id=target_listing_id and state in ('processing','published','scheduled')
    ) then raise exception 'Conflicting Pulse operation'; end if;
    return existing_id;
  end if;

  select * into status
  from public.cribwise_property_statuses
  where id=target_status_id and publisher_account=who for update;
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

  select count(*),count(*) filter(where upload_state='processed' and processing_state='processed'),
    count(*) filter(where is_cover)
  into media_count,processed_count,cover_count
  from public.cribwise_property_status_media
  where status_id=target_status_id;
  if media_count<1 or processed_count<>media_count or cover_count<>1
  then raise exception 'Pulse media must finish processing'; end if;
  if (select count(*) from public.cribwise_property_statuses s
      where s.publisher_account=who and s.listing_id=target_listing_id
        and s.state in ('published','scheduled','processing')
        and s.id<>target_status_id)>=3
  then raise exception 'Active status limit reached'; end if;

  if schedule_at<=clock_timestamp() then schedule_at:=null; end if;
  v_start:=coalesce(schedule_at,clock_timestamp());
  v_end:=least(
    v_start+interval '7 days',
    coalesce(until_at,v_start+interval '7 days'),
    case when category='Viewing opportunity'
      then coalesce(nullif(detail,'')::timestamptz,v_start+interval '7 days')
      else v_start+interval '7 days'
    end
  );
  if v_end<=v_start then raise exception 'Invalid Pulse expiry'; end if;

  update public.cribwise_property_statuses s
  set category=coalesce(p_status->>'category','General update'),
    detail=coalesce(btrim(p_status->>'detail'),''),
    caption=coalesce(btrim(p_status->>'caption'),''),
    tags=coalesce(p_status->>'tags',''),
    state=case when schedule_at is not null and schedule_at>clock_timestamp()
      then 'scheduled' else 'processing' end,
    scheduled_at=schedule_at,
    published_at=case when schedule_at is null then v_start else null end,
    expires_at=v_end,
    idempotency_key=p_idempotency_key,
    processing_attempts=0,
    processing_error=null
  where s.id=target_status_id
    and s.publisher_account=who
    and s.listing_id=target_listing_id
    and s.state in ('draft','failed')
    and s.moderation='clear';
  if not found then raise exception 'Status cannot be published'; end if;
  return target_status_id;
end $$;

grant usage on schema private to kw_backend_worker;

create or replace function private.complete_cribwise_property_status_processing(p_status_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare status public.cribwise_property_statuses;
begin
  if current_setting('role',true) is distinct from 'kw_backend_worker' then raise exception 'Worker unavailable'; end if;
  select * into status
  from public.cribwise_property_statuses
  where id=p_status_id for update;
  if not found then return 'lost'; end if;
  if status.state<>'processing'
    or status.moderation<>'clear'
  then return 'lost'; end if;
  if status.expires_at<=clock_timestamp() or not exists(
    select from public.cribwise_property_status_media m where m.status_id=p_status_id and m.is_cover
  ) then return 'lost'; end if;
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
  if current_setting('role',true) is distinct from 'kw_backend_worker'
    or p_limit is null or p_limit not between 1 and 20
    or coalesce(cardinality(p_types),0)<1
    or coalesce(cardinality(p_types),0)>20
  then raise exception 'Worker claim unavailable'; end if;
  perform pg_advisory_xact_lock(109,1);
  for expired in
    select e.id,e.lease_token
    from private.cribwise_outbox_events e
    where e.status='running' and e.lease_until<=clock_timestamp()
      and e.aggregate_type=any(p_types)
    order by e.lease_until limit p_limit for update skip locked
  loop
    update private.cribwise_outbox_events e
      set status=case when e.attempts>=e.max_attempts then 'failed' else 'retry' end,
        lease_token=null,lease_until=null,updated_at=clock_timestamp()
      where e.id=expired.id;
  end loop;
  return query
  with due as (
    select e.id
    from private.cribwise_outbox_events e
    where e.status in ('pending','retry')
      and e.attempts<e.max_attempts and e.scheduled_at<=statement_timestamp()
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
  if current_setting('role',true) is distinct from 'kw_backend_worker'
    or p_outcome is null or p_outcome not in ('success','transient','permanent','lease_expired')
  then raise exception 'Worker settlement unavailable'; end if;
  select * into event
  from private.cribwise_outbox_events
  where id=p_id and lease_token=p_token and status='running' and lease_until>clock_timestamp()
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
  mime text:=lower(coalesce(p_mime,''));
  slot integer;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_status_id is null or p_media_id is null or p_kind not in ('photo','video')
    or length(btrim(p_alt)) not between 1 and 250
    or p_size is null or p_size not between 1 and 67108864
    then raise exception 'Invalid Pulse media'; end if;
  if p_kind='photo' and mime not in ('image/jpeg','image/png','image/webp','image/avif')
    then raise exception 'Unsupported image type'; end if;
  if p_kind='video' and mime not in ('video/mp4','video/webm','video/quicktime')
    then raise exception 'Unsupported video type'; end if;
  select * into status
  from public.cribwise_property_statuses
  where id=p_status_id and publisher_account=who for update;
  if not found or status.state not in ('draft','failed') or status.moderation='restricted'
  then raise exception 'Status unavailable for media upload'; end if;
  if exists(
    select 1 from public.cribwise_property_status_media
    where id=p_media_id and status_id<>p_status_id
  ) then raise exception 'Media belongs to another status'; end if;
  select sort_order into slot from public.cribwise_property_status_media where id=p_media_id;
  if slot is null then
    select min(n) into slot from generate_series(0,4) n where not exists (
      select from public.cribwise_property_status_media where status_id=p_status_id and sort_order=n
    );
    if slot is null then raise exception 'Five media items maximum'; end if;
  end if;
  if p_is_cover then
    update public.cribwise_property_status_media set is_cover=false
      where status_id=p_status_id and id<>p_media_id;
  end if;
  object_key:=who::text||'/'||p_status_id::text||'/'||p_media_id::text||'.'||
    case mime when 'image/jpeg' then 'jpg' when 'video/quicktime' then 'mov'
      else split_part(mime,'/',2) end;
  insert into public.cribwise_property_status_media(
    id,status_id,sort_order,kind,object_key,alt_text,overlay,zoom,x,y,duration_seconds,
    start_seconds,end_seconds,poster_seconds,muted,is_cover,mime_type,size_bytes,
    upload_state,processing_state
  ) values(
    p_media_id,p_status_id,
    slot,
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
  return jsonb_build_object('objectKey',object_key,'bucket','pulse-status-media','statusId',p_status_id,'mediaId',p_media_id);
end $$;

create or replace function public.confirm_cribwise_pulse_media_upload(
  p_status_id uuid,p_media_id uuid,p_sha256 text,p_mime text,p_size integer
) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_sha256 is null or p_size is null or p_mime is null or p_sha256 !~ '^[0-9a-f]{64}$'
    or p_size not between 1 and 67108864
    or p_mime not in (
      'image/jpeg','image/png','image/webp','image/avif',
      'video/mp4','video/webm','video/quicktime'
    ) then raise exception 'Invalid uploaded media'; end if;
  perform from public.cribwise_property_statuses
    where id=p_status_id and publisher_account=who and state in ('draft','failed')
      and moderation='clear' for update;
  if not found then raise exception 'Pulse media unavailable'; end if;
  update public.cribwise_property_status_media m
    set sha256=p_sha256,mime_type=p_mime,size_bytes=p_size,
      uploaded_at=clock_timestamp(),upload_state='uploaded',
      processing_state='pending'
    from public.cribwise_property_statuses s
    where m.id=p_media_id and m.status_id=p_status_id
      and m.upload_state='requested' and m.mime_type=p_mime and m.size_bytes=p_size
      and s.id=p_status_id and s.publisher_account=who;
  if not found then raise exception 'Pulse media unavailable'; end if;
  perform private.enqueue_cribwise_outbox(
    who,'property_status_media',p_media_id,'pulse_media.process',
    jsonb_build_object(
      'statusId',p_status_id,'mediaId',p_media_id,
      'objectKey',(select m.object_key from public.cribwise_property_status_media m where m.id=p_media_id),
      'mime',p_mime,'size',p_size,'sha256',p_sha256
    ),
    gen_random_uuid()
  );
end $$;

commit;
