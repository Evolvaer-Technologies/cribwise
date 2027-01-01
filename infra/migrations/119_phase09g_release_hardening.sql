begin;

create or replace function public.report_cribwise_property_status(
  p_status_id uuid,p_category text,p_reason text
) returns uuid
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); report_id uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_category not in ('misleading','inappropriate','fraudulent','discriminatory','copyright','unsafe','other')
    or length(btrim(p_reason)) not between 1 and 600
  then raise exception 'Invalid Pulse report'; end if;
  insert into public.cribwise_property_status_reports(status_id,reporter_account,category,reason)
  values(p_status_id,who,p_category,btrim(p_reason))
  on conflict(status_id,reporter_account) do update set
    category=excluded.category,reason=excluded.reason,state='pending',resolved_at=null
  returning id into report_id;
  return report_id;
end $$;
revoke all on function public.report_cribwise_property_status(uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.report_cribwise_property_status(uuid,text,text)
  to authenticated;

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
  and s.publisher_account is not null
  and exists(
    select 1
    from kw_community.listing_contributor_claims c
    join kw_community.contributor_roles r on r.account=c.account
    where c.account=s.publisher_account
      and c.listing_id=s.listing_id
      and c.status='verified'
      and c.authority_status='verified'
      and r.role in ('landlord','agent')
      and r.verification_status='verified'
  );
revoke all on public.cribwise_property_status_feed
  from public,anon,authenticated,service_role;
grant select on public.cribwise_property_status_feed
  to anon,authenticated,service_role;

grant select on public.cribwise_property_statuses to service_role;
grant select on public.cribwise_property_status_media to service_role;

drop policy if exists property_status_public_read on public.cribwise_property_statuses;
create policy property_status_public_read on public.cribwise_property_statuses
  for select to anon,authenticated using(
    state='published'
    and moderation='clear'
    and published_at is not null
    and expires_at is not null
    and expires_at>clock_timestamp()
    and publisher_account is not null
    and exists(select 1 from public.cribwise_listings l
      where l.id=listing_id and l.published)
    and exists(
      select 1
      from kw_community.listing_contributor_claims c
      join kw_community.contributor_roles r on r.account=c.account
      where c.account=publisher_account
        and c.listing_id=listing_id
        and c.status='verified'
        and c.authority_status='verified'
        and r.role in ('landlord','agent')
        and r.verification_status='verified'
    )
  );

drop policy if exists property_status_media_public_read on public.cribwise_property_status_media;
create policy property_status_media_public_read on public.cribwise_property_status_media
  for select to anon,authenticated using(
    exists(
      select 1 from public.cribwise_property_statuses s
      where s.id=status_id
        and s.state='published'
        and s.moderation='clear'
        and s.publisher_account is not null
        and s.expires_at is not null
        and s.expires_at>clock_timestamp()
        and exists(
          select 1
          from kw_community.listing_contributor_claims c
          join kw_community.contributor_roles r on r.account=c.account
          where c.account=s.publisher_account
            and c.listing_id=s.listing_id
            and c.status='verified'
            and c.authority_status='verified'
            and r.role in ('landlord','agent')
            and r.verification_status='verified'
        )
    )
  );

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
  if p_filter not in ('for-you','saved','price','availability','viewing')
  then raise exception 'Invalid Pulse filter'; end if;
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
      s.id as status_id,s.property_id,s.category,s.detail,s.caption,s.tags,
      s.published_at,s.expires_at,r.role publisher_role,r.verification_status publisher_verification,
      ai.id intention_id,ai.name intention_name,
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
      max(c.intention_name) intention_name,
      max(c.property_id::text)::uuid property_id
    from candidates c
    group by c.listing_id
  ),
  eligible as (
    select g.*,
      jsonb_build_object(
        'intentionId',g.intention_id,'intentionName',coalesce(g.intention_name,'Housing intention'),
        'matched',jsonb_build_array('Verified property update'),
        'preferred','[]'::jsonb,'unmatched','[]'::jsonb,'unknown','[]'::jsonb,
        'budget','unknown','location','unknown','availability','suitable','commute','unknown'
      ) explanation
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
        'propertyKey',p.listing_id,'propertyId',p.property_id,'listingId',p.listing_id,
        'statuses',p.statuses,'explanation',p.explanation,
        'unseen',case when p.seen then 0 else jsonb_array_length(p.statuses) end,
        'updatedAt',p.updated_at
      ) order by p.seen asc,p.updated_at desc,p.listing_id)
      from (
        select * from paged
        order by seen asc,updated_at desc,listing_id
        limit p_limit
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
  expires_at timestamptz;
  published_at timestamptz;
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

  select id into existing_id
  from public.cribwise_property_statuses
  where publisher_account=who and idempotency_key=p_idempotency_key;
  if found then return existing_id; end if;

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

  select count(*),count(*) filter(where upload_state='processed'),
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

  published_at:=coalesce(schedule_at,clock_timestamp());
  expires_at:=least(
    published_at+interval '7 days',
    coalesce(until_at,published_at+interval '7 days'),
    case when category='Viewing opportunity'
      then coalesce(nullif(detail,'')::timestamptz,published_at+interval '7 days')
      else published_at+interval '7 days'
    end
  );
  if expires_at<=published_at then raise exception 'Invalid Pulse expiry'; end if;

  update public.cribwise_property_statuses s
  set category=coalesce(p_status->>'category','General update'),
    detail=coalesce(btrim(p_status->>'detail'),''),
    caption=coalesce(btrim(p_status->>'caption'),''),
    tags=coalesce(p_status->>'tags',''),
    state=case when schedule_at is not null and schedule_at>clock_timestamp()
      then 'scheduled' else 'processing' end,
    scheduled_at=schedule_at,
    published_at=case when schedule_at is null then published_at else null end,
    expires_at=expires_at,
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

create or replace function private.complete_cribwise_property_status_processing(p_status_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare status public.cribwise_property_statuses;
begin
  if current_user<> 'kw_backend_worker' then raise exception 'Worker unavailable'; end if;
  select * into status
  from public.cribwise_property_statuses
  where id=p_status_id for update;
  if not found then return 'lost'; end if;
  if status.state<>'processing'
    or status.moderation<>'clear'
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
  if current_user<> 'kw_backend_worker'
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
  if current_user<> 'kw_backend_worker'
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

commit;
