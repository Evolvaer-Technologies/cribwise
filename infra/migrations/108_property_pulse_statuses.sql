begin;

create table public.cribwise_property_statuses (
  id uuid primary key default gen_random_uuid(),
  publisher_account uuid references auth.users(id) on delete set null,
  listing_id uuid not null references public.cribwise_listings(id) on delete restrict,
  property_id uuid,
  idempotency_key uuid not null,
  category text not null check(category in (
    'New availability','Property walkthrough','Price reduction','Viewing opportunity',
    'Renovation update','Property feature','Future availability','Local area highlight','General update'
  )),
  detail text not null check(length(btrim(detail)) between 1 and 140),
  caption text not null check(length(btrim(caption)) between 1 and 500),
  tags text not null default '' check(length(tags)<=120),
  state text not null default 'draft' check(state in (
    'draft','processing','scheduled','published','failed','expired','withdrawn','restricted','archived'
  )),
  scheduled_at timestamptz,
  published_at timestamptz,
  expires_at timestamptz,
  moderation text not null default 'clear' check(moderation in ('clear','reported','restricted','appealed')),
  reason text not null default '',
  version integer not null default 1 check(version>0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(publisher_account,idempotency_key),
  check(published_at is null or expires_at is null or published_at<expires_at)
);
create index cribwise_property_status_active
  on public.cribwise_property_statuses(listing_id,state,expires_at desc)
  where state in ('published','scheduled');
create index cribwise_property_status_publisher
  on public.cribwise_property_statuses(publisher_account,created_at desc);

create table public.cribwise_property_status_media (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.cribwise_property_statuses(id) on delete cascade,
  sort_order integer not null check(sort_order between 0 and 4),
  kind text not null check(kind in ('photo','video')),
  object_key text not null check(length(object_key) between 1 and 240),
  alt_text text not null check(length(btrim(alt_text)) between 1 and 250),
  overlay text not null default '' check(length(overlay)<=80),
  zoom numeric not null default 1 check(zoom between 1 and 3),
  x numeric not null default 50 check(x between 0 and 100),
  y numeric not null default 50 check(y between 0 and 100),
  duration_seconds numeric,
  start_seconds numeric,
  end_seconds numeric,
  poster_seconds numeric,
  muted boolean not null default true,
  is_cover boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  unique(status_id,sort_order),
  check(kind='video' or (duration_seconds is null and start_seconds is null and end_seconds is null and poster_seconds is null)),
  check(kind='photo' or (duration_seconds>0 and start_seconds>=0 and end_seconds>start_seconds and end_seconds<=duration_seconds))
);
create unique index cribwise_property_status_one_cover
  on public.cribwise_property_status_media(status_id) where is_cover;

create function private.version_cribwise_property_status()
returns trigger language plpgsql set search_path='' as $$
begin
  new.version:=old.version+1;
  new.updated_at:=clock_timestamp();
  return new;
end $$;
revoke all on function private.version_cribwise_property_status() from public,anon,authenticated,service_role;
create trigger cribwise_property_status_version
before update on public.cribwise_property_statuses
for each row execute function private.version_cribwise_property_status();

alter table public.cribwise_property_statuses enable row level security;
alter table public.cribwise_property_status_media enable row level security;
revoke all on public.cribwise_property_statuses,
  public.cribwise_property_status_media from public,anon,authenticated,service_role;

create policy property_status_public_read on public.cribwise_property_statuses
  for select to anon,authenticated using(
    state='published'
    and published_at is not null
    and expires_at is not null
    and expires_at>clock_timestamp()
    and exists(select 1 from public.cribwise_listings l
      where l.id=public.cribwise_property_statuses.listing_id and l.published)
    and exists(
      select 1
      from kw_community.listing_contributor_claims c
      join kw_community.contributor_roles r on r.account=c.account
      where c.listing_id=public.cribwise_property_statuses.listing_id
        and c.status='verified'
        and c.authority_status='verified'
        and r.role in ('landlord','agent')
        and r.verification_status='verified'
    )
  );
create policy property_status_media_public_read on public.cribwise_property_status_media
  for select to anon,authenticated using(
    exists(select 1 from public.cribwise_property_statuses s
      where s.id=status_id and s.state='published'
        and s.expires_at is not null and s.expires_at>clock_timestamp())
  );

create view public.cribwise_property_status_feed
with (security_invoker=false) as
select s.id,s.listing_id,s.property_id,s.category,s.detail,s.caption,s.tags,
  s.state,s.published_at,s.expires_at,s.moderation,s.reason,s.created_at
from public.cribwise_property_statuses s
where s.state='published'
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
grant select on public.cribwise_property_status_feed to anon,authenticated;

create function public.cribwise_publish_property_status(
  p_status jsonb,p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  status_id uuid := nullif(p_status->>'id','')::uuid;
  target_listing_id uuid := nullif(p_status->>'listingId','')::uuid;
  property_id uuid := nullif(p_status->>'propertyId','')::uuid;
  category text := p_status->>'category';
  detail text := btrim(p_status->>'detail');
  caption text := btrim(p_status->>'caption');
  schedule_at timestamptz := nullif(p_status->>'schedule','')::timestamptz;
  until_at timestamptz := nullif(p_status->>'until','')::timestamptz;
  expires_at timestamptz;
  published_at timestamptz;
  state text;
  existing_id uuid;
  media jsonb := coalesce(p_status->'media','[]'::jsonb);
  media_item jsonb;
  media_count integer;
  media_index integer;
  cover_set boolean := false;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if status_id is null or target_listing_id is null or p_idempotency_key is null
    or jsonb_typeof(p_status)<> 'object' or jsonb_typeof(media)<> 'array'
    then raise exception 'Invalid Pulse status'; end if;
  if p_status - array[
    'id','listingId','propertyId','category','detail','caption','tags','schedule','until','copyOf','media','cover'
  ] <> '{}'::jsonb then raise exception 'Invalid Pulse fields'; end if;
  if category not in (
    'New availability','Property walkthrough','Price reduction','Viewing opportunity',
    'Renovation update','Property feature','Future availability','Local area highlight','General update'
  ) then raise exception 'Invalid Pulse category'; end if;
  if length(detail) not between 1 and 140 or length(caption) not between 1 and 500
    then raise exception 'Incomplete Pulse status'; end if;
  perform from kw_community.contributor_roles r
    where r.account=who and r.role in ('landlord','agent') and r.verification_status='verified'
    for update;
  if not found then raise exception 'Verified professional role required'; end if;
  if not exists(
    select 1 from kw_community.listing_contributor_claims c
    where c.account=who and c.listing_id=target_listing_id
      and c.status='verified' and c.authority_status='verified'
  ) then raise exception 'Active property authority required'; end if;
  if not exists(select 1 from public.cribwise_listings l where l.id=target_listing_id and l.published)
    then raise exception 'Listing unavailable'; end if;
  select id into existing_id from public.cribwise_property_statuses
    where publisher_account=who and idempotency_key=p_idempotency_key;
  if found then return existing_id; end if;
  if (select count(*) from public.cribwise_property_statuses s
      where s.publisher_account=who and s.listing_id=target_listing_id
        and s.state in ('published','scheduled')) >= 3
    then raise exception 'Active status limit reached'; end if;
  media_count:=jsonb_array_length(media);
  if media_count>5 then raise exception 'Five media items maximum'; end if;
  if media_count=0 then raise exception 'Pulse media is required'; end if;
  published_at:=coalesce(schedule_at,clock_timestamp());
  expires_at:=least(published_at+interval '7 days',
    coalesce(until_at,published_at+interval '7 days'),
    case when category='Viewing opportunity' then
      coalesce(nullif(detail,'')::timestamptz,published_at+interval '7 days')
      else published_at+interval '7 days' end);
  if expires_at<=published_at then raise exception 'Invalid Pulse expiry'; end if;
  state:=case when schedule_at is not null and schedule_at>clock_timestamp() then 'scheduled' else 'published' end;
  insert into public.cribwise_property_statuses(
    id,publisher_account,listing_id,property_id,idempotency_key,category,detail,caption,tags,
    state,scheduled_at,published_at,expires_at,moderation,reason
  ) values(
    status_id,who,target_listing_id,property_id,p_idempotency_key,category,detail,caption,
    coalesce(p_status->>'tags',''),state,schedule_at,
    case when state='published' then published_at else null end,
    expires_at,'clear',''
  );
  for media_index in 0..media_count-1 loop
    media_item:=media->media_index;
    if media_item->>'kind' not in ('photo','video')
      or nullif(btrim(media_item->>'id'),'') is null
      or length(coalesce(btrim(media_item->>'alt'),''))<1
      then raise exception 'Invalid Pulse media'; end if;
    insert into public.cribwise_property_status_media(
      status_id,sort_order,kind,object_key,alt_text,overlay,zoom,x,y,
      duration_seconds,start_seconds,end_seconds,poster_seconds,muted,
      is_cover
    ) values(
      status_id,media_index,media_item->>'kind','pulse/'||coalesce(media_item->>'id',''),
      media_item->>'alt',coalesce(media_item->>'overlay',''),
      coalesce((media_item->>'zoom')::numeric,1),
      coalesce((media_item->>'x')::numeric,50),
      coalesce((media_item->>'y')::numeric,50),
      nullif(media_item->>'duration','')::numeric,
      nullif(media_item->>'start','')::numeric,
      nullif(media_item->>'end','')::numeric,
      nullif(media_item->>'poster','')::numeric,
      coalesce((media_item->>'muted')::boolean,true),
      (p_status->>'cover')=media_item->>'id'
    );
    if (p_status->>'cover')=media_item->>'id' then cover_set:=true; end if;
  end loop;
  if not cover_set then raise exception 'Choose a Pulse cover'; end if;
  return status_id;
end $$;

create function public.cribwise_withdraw_property_status(p_id uuid,p_expected_version integer)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); status public.cribwise_property_statuses;
begin
  if who is null then raise exception 'Sign in required'; end if;
  select * into status from public.cribwise_property_statuses
    where id=p_id and publisher_account=who for update;
  if not found or status.version<>p_expected_version then raise exception 'Status changed or unavailable'; end if;
  if status.state not in ('published','scheduled','processing') then raise exception 'Status cannot be withdrawn'; end if;
  update public.cribwise_property_statuses
    set state='withdrawn',expires_at=clock_timestamp(),reason='Withdrawn by publisher'
    where id=p_id;
end $$;

create function public.cribwise_expire_property_statuses()
returns integer language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
  update public.cribwise_property_statuses
    set state='expired',reason='Default seven-day expiry',updated_at=clock_timestamp()
    where state in ('published','scheduled') and expires_at<=clock_timestamp();
  get diagnostics changed=row_count;
  return changed;
end $$;

revoke all on function public.cribwise_publish_property_status(jsonb,uuid),
  public.cribwise_withdraw_property_status(uuid,integer),
  public.cribwise_expire_property_statuses() from public,anon,authenticated,service_role;
grant execute on function public.cribwise_publish_property_status(jsonb,uuid),
  public.cribwise_withdraw_property_status(uuid,integer) to authenticated;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    if exists(select 1 from storage.buckets where id='pulse-status-media')
      then raise exception 'Pulse status media bucket already exists'; end if;
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    values('pulse-status-media','pulse-status-media',false,67108864,
      array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm','video/quicktime']);
  end if;
end $$;

commit;
