begin;

create table public.cribwise_property_events (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid,
  property_id uuid,
  status_id uuid references public.cribwise_property_statuses(id) on delete set null,
  kind text not null check(kind in (
    'price','availability','renovation','listing','provenance','temporary','significant'
  )),
  provenance text not null check(provenance in (
    'verified','publisher','community','external','ai','unknown','outdated'
  )),
  source text not null check(length(btrim(source)) between 1 and 160),
  observed_at timestamptz not null,
  effective_at timestamptz not null default clock_timestamp(),
  payload jsonb not null default '{}'::jsonb
    check(jsonb_typeof(payload)='object' and pg_column_size(payload)<=12000),
  idempotency_key uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  unique(idempotency_key),
  foreign key(listing_id) references public.cribwise_listings(id) on delete set null,
  foreign key(property_id) references public.cribwise_properties(id) on delete set null
);
create index cribwise_property_event_listing
  on public.cribwise_property_events(listing_id,effective_at desc)
  where listing_id is not null;
create index cribwise_property_event_property
  on public.cribwise_property_events(property_id,effective_at desc)
  where property_id is not null;

alter table public.cribwise_property_events enable row level security;
revoke all on public.cribwise_property_events from public,anon,authenticated,service_role;
grant select on public.cribwise_property_events to anon,authenticated;
create policy property_event_public_read on public.cribwise_property_events
  for select to anon,authenticated
  using(
    listing_id is null
    or exists(select 1 from public.cribwise_listings l
      where l.id=listing_id and l.published)
  );

create table public.cribwise_group_property_shares (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.cribwise_groups(id) on delete cascade,
  listing_id uuid not null references public.cribwise_listings(id) on delete restrict,
  property_id uuid references public.cribwise_properties(id) on delete set null,
  status_id uuid references public.cribwise_property_statuses(id) on delete set null,
  shared_by uuid not null references auth.users(id) on delete cascade,
  idempotency_key uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  unique(group_id,idempotency_key)
);
create index cribwise_group_property_share_group
  on public.cribwise_group_property_shares(group_id,created_at desc);
create index cribwise_group_property_share_property
  on public.cribwise_group_property_shares(property_id) where property_id is not null;

alter table public.cribwise_group_property_shares enable row level security;
revoke all on public.cribwise_group_property_shares from public,anon,authenticated,service_role;
grant select,insert,delete on public.cribwise_group_property_shares to authenticated;
create policy group_property_share_member_read on public.cribwise_group_property_shares
  for select to authenticated
  using(group_id in (select private.cribwise_member_group_ids()));
create policy group_property_share_member_insert on public.cribwise_group_property_shares
  for insert to authenticated
  with check(
    shared_by=(select auth.uid())
    and group_id in (select private.cribwise_member_group_ids())
  );
create policy group_property_share_member_delete on public.cribwise_group_property_shares
  for delete to authenticated
  using(
    shared_by=(select auth.uid())
    and group_id in (select private.cribwise_member_group_ids())
  );

create function public.save_cribwise_property_event(
  p_listing_id uuid,p_property_id uuid,p_status_id uuid,p_kind text,
  p_provenance text,p_source text,p_observed_at timestamptz,p_payload jsonb,p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  event_id uuid;
  professional boolean;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_listing_id is null or p_kind not in ('price','availability','renovation','listing','provenance','temporary','significant')
    or p_provenance not in ('verified','publisher','community','external','ai','unknown','outdated')
    or length(btrim(coalesce(p_source,''))) not between 1 and 160
    or p_observed_at is null or jsonb_typeof(p_payload)<> 'object'
    or p_idempotency_key is null
  then raise exception 'Invalid property event'; end if;
  if not exists(select 1 from public.cribwise_property_statuses s
    where s.id=p_status_id and s.publisher_account=who)
    and p_status_id is not null
  then raise exception 'Property status unavailable'; end if;
  select exists(
    select 1 from kw_community.listing_contributor_claims c
    join kw_community.contributor_roles r on r.account=c.account
    where c.account=who and c.listing_id=p_listing_id
      and c.status='verified' and c.authority_status='verified'
      and r.role in ('landlord','agent') and r.verification_status='verified'
  ) into professional;
  if p_provenance in ('verified','publisher') and not professional
    then raise exception 'Publisher authority required'; end if;
  select id into event_id from public.cribwise_property_events
    where idempotency_key=p_idempotency_key;
  if found then return event_id; end if;
  insert into public.cribwise_property_events(
    listing_id,property_id,status_id,kind,provenance,source,observed_at,payload,idempotency_key
  ) values(
    p_listing_id,p_property_id,p_status_id,p_kind,p_provenance,p_source,p_observed_at,p_payload,p_idempotency_key
  ) returning id into event_id;
  return event_id;
end $$;

create function public.save_cribwise_library_item(
  p_kind text,p_item_id text,p_payload jsonb,p_idempotency_key uuid default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  existing public.cribwise_library;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_kind not in ('house','tray','comparison')
    or length(btrim(p_item_id)) not between 1 and 200
    or jsonb_typeof(p_payload)<> 'object'
  then raise exception 'Invalid library item'; end if;
  if p_kind in ('house','tray') and not exists(
    select 1 from public.cribwise_listings l
    where l.id::text=p_item_id and l.published
  ) then raise exception 'Property unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text,115));
  select * into existing
  from public.cribwise_library
  where user_id=who and kind=p_kind and item_id=p_item_id;
  if found then
    update public.cribwise_library
    set payload=p_payload,updated_at=clock_timestamp()
    where user_id=who and kind=p_kind and item_id=p_item_id;
  else
    insert into public.cribwise_library(user_id,kind,item_id,payload)
    values(who,p_kind,p_item_id,p_payload);
  end if;
  return (select to_jsonb(l)
    from public.cribwise_library l
    where l.user_id=who and l.kind=p_kind and l.item_id=p_item_id);
end $$;

create function public.remove_cribwise_library_item(p_kind text,p_item_id text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if p_kind not in ('house','tray','comparison') then raise exception 'Invalid library item'; end if;
  delete from public.cribwise_library
  where user_id=auth.uid() and kind=p_kind and item_id=p_item_id;
end $$;

create function public.share_cribwise_group_property(
  p_group_id uuid,p_listing_id uuid,p_property_id uuid,p_status_id uuid,p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  share_id uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_group_id is null or p_listing_id is null or p_idempotency_key is null
  then raise exception 'Invalid property share'; end if;
  if p_group_id not in (select private.cribwise_member_group_ids())
  then raise exception 'Group membership required'; end if;
  if not exists(select 1 from public.cribwise_listings l
    where l.id=p_listing_id and l.published)
  then raise exception 'Property unavailable'; end if;
  if p_property_id is not null and not exists(
    select 1 from public.cribwise_properties p where p.id=p_property_id
  ) then raise exception 'Canonical property unavailable'; end if;
  if p_status_id is not null and not exists(
    select 1 from public.cribwise_property_statuses s
    where s.id=p_status_id and s.listing_id=p_listing_id
  ) then raise exception 'Status unavailable'; end if;
  select id into share_id
  from public.cribwise_group_property_shares
  where group_id=p_group_id and idempotency_key=p_idempotency_key;
  if found then return share_id; end if;
  insert into public.cribwise_group_property_shares(
    group_id,listing_id,property_id,status_id,shared_by,idempotency_key
  ) values(p_group_id,p_listing_id,p_property_id,p_status_id,who,p_idempotency_key)
  returning id into share_id;
  return share_id;
end $$;

create function public.cribwise_property_consistency(p_listing_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((
    select jsonb_build_object(
      'listingId',l.id,
      'propertyId',(
        select ro.property_id from public.cribwise_rental_offers ro
        where ro.listing_id=l.id order by ro.created_at desc limit 1
      ),
      'name',l.name,'area',l.area,'rent',l.rent,'bills',l.bills,
      'beds',l.beds,'garden',l.garden,'move',l.move,'published',l.published,
      'activeStatusCount',(
        select count(*)::int from public.cribwise_property_statuses s
        where s.listing_id=l.id and s.state='published'
          and s.expires_at>clock_timestamp()
      ),
      'latestStatusAt',(
        select max(s.published_at) from public.cribwise_property_statuses s
        where s.listing_id=l.id and s.state='published'
      ),
      'latestEvent',(
        select jsonb_build_object(
          'kind',e.kind,'provenance',e.provenance,'source',e.source,
          'observedAt',e.observed_at,'payload',e.payload
        ) from public.cribwise_property_events e
        where e.listing_id=l.id order by e.effective_at desc limit 1
      )
    )
    from public.cribwise_listings l
    where l.id=p_listing_id and l.published
  ),'null'::jsonb)
$$;

create function public.cribwise_property_events(p_listing_id uuid,p_limit integer default 50)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'listingId',e.listing_id,'propertyId',e.property_id,
    'statusId',e.status_id,'kind',e.kind,'provenance',e.provenance,
    'source',e.source,'observedAt',e.observed_at,'effectiveAt',e.effective_at,
    'payload',e.payload
  ) order by e.effective_at desc),'[]'::jsonb)
  from (
    select * from public.cribwise_property_events
    where listing_id=p_listing_id
    order by effective_at desc
    limit greatest(1,least(coalesce(p_limit,50),100))
  ) e;
$$;

create function private.record_property_listing_event()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' or new.rent is distinct from old.rent then
    insert into public.cribwise_property_events(
      listing_id,kind,provenance,source,observed_at,payload,idempotency_key
    ) values(
      new.id,'price','external','Published listing',
      clock_timestamp(),
      jsonb_build_object('rent',new.rent,'previousRent',case when tg_op='UPDATE' then old.rent else null end),
      gen_random_uuid()
    )
    on conflict(idempotency_key) do nothing;
  end if;
  if tg_op='UPDATE' and new.published is distinct from old.published then
    insert into public.cribwise_property_events(
      listing_id,kind,provenance,source,observed_at,payload,idempotency_key
    ) values(
      new.id,'listing','verified','Listing publication',
      clock_timestamp(),
      jsonb_build_object('published',new.published,'previousPublished',old.published),
      gen_random_uuid()
    )
    on conflict(idempotency_key) do nothing;
  end if;
  return new;
end $$;

revoke all on function private.record_property_listing_event() from public,anon,authenticated,service_role;
create trigger cribwise_property_listing_event
after insert or update on public.cribwise_listings
for each row execute function private.record_property_listing_event();

create function private.record_property_status_event()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.change_confirmed=true
    and new.change_kind in ('price','availability')
    and (
      tg_op='INSERT'
      or old.change_confirmed is distinct from new.change_confirmed
      or old.change_kind is distinct from new.change_kind
      or old.proposed_price_minor is distinct from new.proposed_price_minor
      or old.proposed_availability_date is distinct from new.proposed_availability_date
    )
  then
    insert into public.cribwise_property_events(
      listing_id,property_id,status_id,kind,provenance,source,
      observed_at,effective_at,payload,idempotency_key
    ) values(
      new.listing_id,new.property_id,new.id,new.change_kind,'publisher','Pulse publication',
      clock_timestamp(),clock_timestamp(),
      jsonb_build_object(
        'changeKind',new.change_kind,
        'proposedPriceMinor',new.proposed_price_minor,
        'proposedAvailabilityDate',new.proposed_availability_date,
        'changeConfirmed',new.change_confirmed
      ),
      new.id
    ) on conflict(idempotency_key) do update set
      property_id=excluded.property_id,
      payload=excluded.payload,
      effective_at=excluded.effective_at;
  end if;
  return new;
end $$;
revoke all on function private.record_property_status_event() from public,anon,authenticated,service_role;
create trigger cribwise_property_status_event
after insert or update on public.cribwise_property_statuses
for each row execute function private.record_property_status_event();

revoke all on function public.save_cribwise_property_event(uuid,uuid,uuid,text,text,text,timestamptz,jsonb,uuid),
  public.save_cribwise_library_item(text,text,jsonb,uuid),
  public.remove_cribwise_library_item(text,text),
  public.share_cribwise_group_property(uuid,uuid,uuid,uuid,uuid),
  public.cribwise_property_consistency(uuid),
  public.cribwise_property_events(uuid,integer) from public,anon;
grant execute on function public.save_cribwise_property_event(uuid,uuid,uuid,text,text,text,timestamptz,jsonb,uuid),
  public.save_cribwise_library_item(text,text,jsonb,uuid),
  public.remove_cribwise_library_item(text,text),
  public.share_cribwise_group_property(uuid,uuid,uuid,uuid,uuid),
  public.cribwise_property_consistency(uuid),
  public.cribwise_property_events(uuid,integer) to anon,authenticated;
revoke execute on function public.save_cribwise_property_event(uuid,uuid,uuid,text,text,text,timestamptz,jsonb,uuid),
  public.save_cribwise_library_item(text,text,jsonb,uuid),
  public.remove_cribwise_library_item(text,text),
  public.share_cribwise_group_property(uuid,uuid,uuid,uuid,uuid) from anon;
grant execute on function public.save_cribwise_property_event(uuid,uuid,uuid,text,text,text,timestamptz,jsonb,uuid),
  public.save_cribwise_library_item(text,text,jsonb,uuid),
  public.remove_cribwise_library_item(text,text),
  public.share_cribwise_group_property(uuid,uuid,uuid,uuid,uuid) to authenticated;

commit;
