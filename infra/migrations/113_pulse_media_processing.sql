begin;

alter table public.cribwise_property_statuses
  add column if not exists change_kind text not null default 'temporary'
    check(change_kind in ('temporary','price','availability')),
  add column if not exists proposed_price_minor bigint check(proposed_price_minor between 0 and 9007199254740991),
  add column if not exists proposed_availability_date date,
  add column if not exists change_confirmed boolean not null default false,
  add column if not exists processing_attempts integer not null default 0 check(processing_attempts between 0 and 8),
  add column if not exists processing_error text;

alter table public.cribwise_property_status_media
  add column if not exists upload_state text not null default 'requested'
    check(upload_state in ('requested','uploaded','processing','processed','failed','orphaned')),
  add column if not exists mime_type text,
  add column if not exists size_bytes integer,
  add column if not exists sha256 text check(sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists processed_object_key text,
  add column if not exists thumbnail_object_key text,
  add column if not exists processing_state text not null default 'pending'
    check(processing_state in ('pending','processing','processed','failed')),
  add column if not exists processing_error text,
  add column if not exists uploaded_at timestamptz,
  add column if not exists processed_at timestamptz;

alter table public.cribwise_property_status_media
  alter column size_bytes drop not null;
alter table public.cribwise_property_status_media
  add constraint pulse_media_object_size check(size_bytes is null or size_bytes between 1 and 67108864);

create table public.cribwise_property_status_reports (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.cribwise_property_statuses(id) on delete cascade,
  reporter_account uuid not null references auth.users(id) on delete cascade,
  category text not null check(category in (
    'misleading','inappropriate','fraudulent','discriminatory','copyright','unsafe','other'
  )),
  reason text not null check(length(btrim(reason)) between 1 and 600),
  state text not null default 'pending' check(state in ('pending','reviewing','actioned','dismissed','appealed')),
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  resolution text,
  unique(status_id,reporter_account)
);
alter table public.cribwise_property_status_reports enable row level security;
revoke all on public.cribwise_property_status_reports from public,anon,authenticated,service_role;
grant insert,select on public.cribwise_property_status_reports to authenticated;
create policy pulse_status_report_owner on public.cribwise_property_status_reports
  for all to authenticated
  using(reporter_account=(select auth.uid()))
  with check(reporter_account=(select auth.uid()));

create table public.cribwise_property_status_moderation (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.cribwise_property_statuses(id) on delete cascade,
  report_id uuid references public.cribwise_property_status_reports(id) on delete set null,
  moderator_account uuid not null references auth.users(id),
  action text not null check(action in ('restrict','restore','withdraw','appeal')),
  rationale text not null check(length(btrim(rationale)) between 1 and 600),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.cribwise_property_status_moderation enable row level security;
revoke all on public.cribwise_property_status_moderation from public,anon,authenticated,service_role;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values('pulse-status-media','pulse-status-media',false,67108864,
        array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm','video/quicktime'])
      on conflict(id) do update set
        public=false,file_size_limit=67108864,
        allowed_mime_types=excluded.allowed_mime_types;
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "pulse status media insert" on storage.objects';
    execute 'create policy "pulse status media insert" on storage.objects for insert to authenticated
      with check(bucket_id=''pulse-status-media''
        and owner_id=(select auth.uid()::text)
        and name ~ (''^''||(select auth.uid()::text)||''/[^/]+/[^/]+$''))';
    execute 'drop policy if exists "pulse status media owner read" on storage.objects';
    execute 'create policy "pulse status media owner read" on storage.objects for select to authenticated
      using(bucket_id=''pulse-status-media'' and owner_id=(select auth.uid()::text))';
    execute 'drop policy if exists "pulse status media owner delete" on storage.objects';
    execute 'create policy "pulse status media owner delete" on storage.objects for delete to authenticated
      using(bucket_id=''pulse-status-media'' and owner_id=(select auth.uid()::text))';
  end if;
end $$;

create function public.save_cribwise_property_status_draft(
  p_status jsonb,p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  target_status_id uuid:=nullif(p_status->>'id','')::uuid;
  target_listing_id uuid:=nullif(p_status->>'listingId','')::uuid;
  existing_id uuid;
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
  select id into existing_id from public.cribwise_property_statuses
    where publisher_account=who and idempotency_key=p_idempotency_key;
  if found then return existing_id; end if;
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
    change_confirmed=excluded.change_confirmed;
  return target_status_id;
end $$;

create function public.prepare_cribwise_pulse_media(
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
  select * into status from public.cribwise_property_statuses
    where id=p_status_id and publisher_account=who for update;
  if not found or status.state not in ('draft','failed')
    then raise exception 'Status unavailable for media upload'; end if;
  if (select count(*) from public.cribwise_property_status_media where status_id=p_status_id)>=5
    and not exists(select 1 from public.cribwise_property_status_media where id=p_media_id)
    then raise exception 'Five media items maximum'; end if;
  object_key:=who::text||'/'||p_status_id::text||'/'||p_media_id::text;
  insert into public.cribwise_property_status_media(
    id,status_id,sort_order,kind,object_key,alt_text,overlay,zoom,x,y,duration_seconds,
    start_seconds,end_seconds,poster_seconds,muted,is_cover,
    mime_type,size_bytes,upload_state,processing_state
  ) values(
    p_media_id,p_status_id,
    coalesce((select max(sort_order)+1 from public.cribwise_property_status_media where status_id=p_status_id),0),
    p_kind,object_key,p_alt,coalesce(p_overlay,''),
    coalesce(p_zoom,1),coalesce(p_x,50),coalesce(p_y,50),
    p_duration,p_start,p_end,p_poster,coalesce(p_muted,true),p_is_cover,
    mime,p_size,'requested','pending'
  ) on conflict(id) do update set
    kind=excluded.kind,object_key=excluded.object_key,alt_text=excluded.alt_text,
    overlay=excluded.overlay,zoom=excluded.zoom,x=excluded.x,y=excluded.y,
    duration_seconds=excluded.duration_seconds,start_seconds=excluded.start_seconds,
    end_seconds=excluded.end_seconds,poster_seconds=excluded.poster_seconds,
    muted=excluded.muted,is_cover=excluded.is_cover,mime_type=excluded.mime_type,
    size_bytes=excluded.size_bytes,upload_state='requested',
    processing_state='pending';
  if p_is_cover then
    update public.cribwise_property_status_media
      set is_cover=false where status_id=p_status_id and id<>p_media_id;
  end if;
  return jsonb_build_object('objectKey',object_key,'bucket','pulse-status-media','statusId',p_status_id,'mediaId',p_media_id);
end $$;

create function private.complete_cribwise_pulse_media(
  p_status_id uuid,p_media_id uuid,p_sha256 text,p_mime text,p_size integer,
  p_duration numeric,p_processed_object_key text,p_thumbnail_object_key text
) returns void language plpgsql security definer set search_path='' as $$
begin
  update public.cribwise_property_status_media
    set sha256=p_sha256,mime_type=p_mime,size_bytes=p_size,duration_seconds=p_duration,
      processed_object_key=p_processed_object_key,thumbnail_object_key=p_thumbnail_object_key,
      uploaded_at=coalesce(uploaded_at,clock_timestamp()),processed_at=clock_timestamp(),
      upload_state='processed',processing_state='processed',processing_error=null
    where id=p_media_id and status_id=p_status_id;
  if not found then raise exception 'Pulse media unavailable'; end if;
end $$;

create function private.fail_cribwise_pulse_media(
  p_status_id uuid,p_media_id uuid,p_error text
) returns void language plpgsql security definer set search_path='' as $$
begin
  update public.cribwise_property_status_media
    set upload_state='failed',processing_state='failed',processing_error=left(p_error,500)
    where id=p_media_id and status_id=p_status_id;
  update public.cribwise_property_statuses
    set state='failed',processing_error=left(p_error,500),
      processing_attempts=least(processing_attempts+1,8)
    where id=p_status_id;
end $$;

create function private.complete_cribwise_property_status_processing(p_status_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare status public.cribwise_property_statuses;
begin
  select * into status from public.cribwise_property_statuses
    where id=p_status_id for update;
  if not found then return 'lost'; end if;
  if exists(
    select 1 from public.cribwise_property_status_media m
    where m.status_id=p_status_id and m.processing_state<>'processed'
  ) then return 'pending'; end if;
  update public.cribwise_property_statuses
    set state=case when scheduled_at is not null and scheduled_at>clock_timestamp()
      then 'scheduled' else 'published' end,
      published_at=case when scheduled_at is null then clock_timestamp() else null end,
      processing_error=null
    where id=p_status_id;
  return 'completed';
end $$;
revoke all on function private.complete_cribwise_property_status_processing(uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.complete_cribwise_property_status_processing(uuid)
  to kw_backend_worker;

create function public.confirm_cribwise_pulse_media_upload(
  p_status_id uuid,p_media_id uuid,p_sha256 text,p_mime text,p_size integer
) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_sha256 !~ '^[0-9a-f]{64}$'
    or p_size not between 1 and 67108864
    or p_mime not in (
      'image/jpeg','image/png','image/webp','image/avif',
      'video/mp4','video/webm','video/quicktime'
    ) then raise exception 'Invalid uploaded media'; end if;
  update public.cribwise_property_status_media m
    set sha256=p_sha256,mime_type=p_mime,size_bytes=p_size,
      uploaded_at=clock_timestamp(),upload_state='uploaded',
      processing_state='pending'
    from public.cribwise_property_statuses s
    where m.id=p_media_id and m.status_id=p_status_id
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

create function public.list_cribwise_property_statuses(p_filter text default null)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
  if who is null then raise exception 'Sign in required'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',s.id,'listingId',s.listing_id,'propertyId',s.property_id,
      'category',s.category,'detail',s.detail,'caption',s.caption,'tags',s.tags,
      'state',s.state,'scheduled',s.scheduled_at,'expires',s.expires_at,
      'published',s.published_at,'moderation',s.moderation,'reason',s.reason,
      'version',s.version,'media',coalesce((
        select jsonb_agg(jsonb_build_object(
          'id',m.id,'kind',m.kind,'objectKey',m.object_key,'alt',m.alt_text,
          'overlay',m.overlay,'zoom',m.zoom,'x',m.x,'y',m.y,
          'duration',m.duration_seconds,'start',m.start_seconds,'end',m.end_seconds,
          'poster',m.poster_seconds,'muted',m.muted,'cover',m.is_cover,
          'uploadState',m.upload_state,'processingState',m.processing_state
        ) order by m.sort_order)
        from public.cribwise_property_status_media m where m.status_id=s.id
      ),'[]'::jsonb)
    ) order by s.updated_at desc)
    from public.cribwise_property_statuses s
    where s.publisher_account=who
      and (p_filter is null or s.state=p_filter)
  ),'[]'::jsonb);
end $$;

create function public.manage_cribwise_property_status(
  p_status_id uuid,p_action text,p_expected_version integer
) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); status public.cribwise_property_statuses;
begin
  if who is null then raise exception 'Sign in required'; end if;
  select * into status from public.cribwise_property_statuses
    where id=p_status_id and publisher_account=who for update;
  if not found or status.version<>p_expected_version
    then raise exception 'Status changed or unavailable'; end if;
  if p_action='withdraw' and status.state in ('published','scheduled','processing') then
    update public.cribwise_property_statuses
      set state='withdrawn',expires_at=clock_timestamp(),reason='Withdrawn by publisher'
      where id=p_status_id;
  elsif p_action='delete' and status.state='draft' then
    delete from public.cribwise_property_statuses where id=p_status_id;
  elsif p_action='archive' and status.state in ('expired','withdrawn','failed','restricted','archived') then
    update public.cribwise_property_statuses set state='archived' where id=p_status_id;
  else
    raise exception 'Action unavailable';
  end if;
end $$;

create function public.report_cribwise_property_status(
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
  update public.cribwise_property_statuses set moderation='reported'
    where id=p_status_id and moderation='clear';
  return report_id;
end $$;

create function public.moderate_cribwise_property_status(
  p_status_id uuid,p_action text,p_rationale text,p_report_id uuid default null
) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
  perform cribwise_admin.authorize('review');
  if p_action not in ('restrict','restore','withdraw','appeal')
    or length(btrim(p_rationale)) not between 1 and 600
    then raise exception 'Invalid moderation action'; end if;
  insert into public.cribwise_property_status_moderation(
    status_id,report_id,moderator_account,action,rationale
  ) values(p_status_id,p_report_id,who,p_action,btrim(p_rationale));
  update public.cribwise_property_statuses
    set state=case p_action
      when 'restrict' then 'restricted'
      when 'withdraw' then 'withdrawn'
      when 'restore' then 'published'
      else state end,
      moderation=case p_action
        when 'restrict' then 'restricted'
        when 'restore' then 'clear'
        when 'appeal' then 'appealed'
        else moderation end,
      expires_at=case p_action when 'withdraw' then clock_timestamp() else expires_at end,
      reason=btrim(p_rationale)
    where id=p_status_id;
  if not found then raise exception 'Pulse status unavailable'; end if;
end $$;

revoke all on function public.save_cribwise_property_status_draft(jsonb,uuid),
  public.prepare_cribwise_pulse_media(uuid,uuid,text,text,text,text,integer,numeric,numeric,numeric,boolean,numeric,numeric,numeric,numeric,boolean),
  public.confirm_cribwise_pulse_media_upload(uuid,uuid,text,text,integer),
  public.list_cribwise_property_statuses(text),
  public.manage_cribwise_property_status(uuid,text,integer),
  public.report_cribwise_property_status(uuid,text,text),
  public.moderate_cribwise_property_status(uuid,text,text,uuid),
  private.complete_cribwise_pulse_media(uuid,uuid,text,text,integer,numeric,text,text),
  private.fail_cribwise_pulse_media(uuid,uuid,text),
  private.complete_cribwise_property_status_processing(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.save_cribwise_property_status_draft(jsonb,uuid),
  public.prepare_cribwise_pulse_media(uuid,uuid,text,text,text,text,integer,numeric,numeric,numeric,boolean,numeric,numeric,numeric,numeric,boolean),
  public.confirm_cribwise_pulse_media_upload(uuid,uuid,text,text,integer),
  public.list_cribwise_property_statuses(text),
  public.manage_cribwise_property_status(uuid,text,integer),
  public.report_cribwise_property_status(uuid,text,text),
  public.moderate_cribwise_property_status(uuid,text,text,uuid) to authenticated;
grant execute on function private.complete_cribwise_pulse_media(uuid,uuid,text,text,integer,numeric,text,text),
  private.fail_cribwise_pulse_media(uuid,uuid,text),
  private.complete_cribwise_property_status_processing(uuid) to kw_backend_worker;

do $$
begin
  execute 'alter table private.cribwise_outbox_events drop constraint if exists cribwise_outbox_events_aggregate_type_check';
  execute 'alter table private.cribwise_outbox_events add constraint cribwise_outbox_events_aggregate_type_check
    check(aggregate_type in (''housing_intent'',''property_status'',''property_status_media'',''property_watch'',''property_event'',''analytics'',''notification''))';
end $$;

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
  media_count integer;
  processed_count integer;
  cover_count integer;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if target_status_id is null or target_listing_id is null or p_idempotency_key is null
    or jsonb_typeof(p_status)<> 'object'
    then raise exception 'Invalid Pulse status'; end if;
  perform from kw_community.contributor_roles r
    where r.account=who and r.role in ('landlord','agent') and r.verification_status='verified';
  if not found then raise exception 'Verified professional role required'; end if;
  if not exists(
    select 1 from kw_community.listing_contributor_claims c
    where c.account=who and c.listing_id=target_listing_id
      and c.status='verified' and c.authority_status='verified'
  ) then raise exception 'Active property authority required'; end if;
  select id into existing_id from public.cribwise_property_statuses
    where publisher_account=who and idempotency_key=p_idempotency_key;
  if found then return existing_id; end if;
  if (select count(*) from public.cribwise_property_statuses s
      where s.publisher_account=who and s.listing_id=target_listing_id
        and s.state in ('published','scheduled','processing'))>=3
    then raise exception 'Active status limit reached'; end if;
  select count(*),count(*) filter(where upload_state='processed'),
    count(*) filter(where is_cover)
  into media_count,processed_count,cover_count
  from public.cribwise_property_status_media m where m.status_id=target_status_id;
  if media_count<1 or processed_count<>media_count or cover_count<>1
    then raise exception 'Pulse media must finish processing'; end if;
  published_at:=coalesce(schedule_at,clock_timestamp());
  expires_at:=least(published_at+interval '7 days',
    coalesce(until_at,published_at+interval '7 days'),
    case when category='Viewing opportunity'
      then coalesce(nullif(detail,'')::timestamptz,published_at+interval '7 days')
      else published_at+interval '7 days' end);
  if expires_at<=published_at then raise exception 'Invalid Pulse expiry'; end if;
  update public.cribwise_property_statuses
    set category=coalesce(p_status->>'category','General update'),
      detail=coalesce(btrim(p_status->>'detail'),''),
      caption=coalesce(btrim(p_status->>'caption'),''),
      tags=coalesce(p_status->>'tags',''),
      state=case when schedule_at is not null and schedule_at>clock_timestamp()
        then 'scheduled' else 'processing' end,
      scheduled_at=schedule_at,
      published_at=case when schedule_at is null then published_at else null end,
      expires_at=expires_at,
      processing_attempts=0,processing_error=null
    where id=target_status_id and publisher_account=who and listing_id=target_listing_id;
  if not found then raise exception 'Pulse draft unavailable'; end if;
  perform private.enqueue_cribwise_outbox(
    who,'property_status',target_status_id,'property_status.process',
    jsonb_build_object('statusId',target_status_id,'listingId',target_listing_id,'category',category),
    p_idempotency_key
  );
  return target_status_id;
end $$;

drop function if exists public.cribwise_publish_property_status_v108(jsonb,uuid);

revoke all on function public.cribwise_publish_property_status(jsonb,uuid)
  from public,anon;
grant execute on function public.cribwise_publish_property_status(jsonb,uuid) to authenticated;

commit;
