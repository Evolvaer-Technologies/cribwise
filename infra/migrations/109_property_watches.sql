begin;

create table public.cribwise_property_watches (
  account_id uuid not null references auth.users(id) on delete cascade,
  property_id uuid,
  listing_id uuid,
  idempotency_key uuid not null,
  categories text[] not null default array[
    'price','availability','viewing','pulse','significant'
  ]::text[],
  frequency text not null default 'daily' check(frequency in ('immediate','daily','weekly')),
  muted boolean not null default false,
  active boolean not null default true,
  version integer not null default 1 check(version>0),
  watched_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(account_id,listing_id),
  unique(account_id,idempotency_key),
  check(listing_id is not null or property_id is not null),
  foreign key(property_id) references public.cribwise_properties(id) on delete cascade,
  foreign key(listing_id) references public.cribwise_listings(id) on delete cascade,
  check(categories<@ array['price','availability','viewing','pulse','significant']::text[])
);
create index cribwise_property_watch_account on public.cribwise_property_watches(account_id,active,updated_at desc);
create index cribwise_property_watch_property on public.cribwise_property_watches(property_id) where property_id is not null;

create function private.version_cribwise_property_watch()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.account_id is distinct from old.account_id or new.listing_id is distinct from old.listing_id
    then raise exception 'Watch identity cannot change'; end if;
  new.version:=old.version+1;
  new.updated_at:=clock_timestamp();
  return new;
end $$;
revoke all on function private.version_cribwise_property_watch() from public,anon,authenticated,service_role;
create trigger cribwise_property_watch_version
before update on public.cribwise_property_watches
for each row execute function private.version_cribwise_property_watch();

alter table public.cribwise_property_watches enable row level security;
revoke all on public.cribwise_property_watches from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.cribwise_property_watches to authenticated;
create policy property_watch_owner on public.cribwise_property_watches
  for all to authenticated
  using(account_id=(select auth.uid()))
  with check(account_id=(select auth.uid()));

create function public.save_cribwise_property_watch(
  p_listing_id uuid,p_property_id uuid,p_idempotency_key uuid,p_preferences jsonb
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  idem public.cribwise_property_watches;
  categories text[];
  frequency text;
  muted boolean;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_listing_id is null or p_idempotency_key is null or jsonb_typeof(p_preferences)<> 'object'
    then raise exception 'Invalid property watch'; end if;
  if p_preferences - array['categories','frequency','muted'] <> '{}'::jsonb
    then raise exception 'Invalid watch preferences'; end if;
  if not exists(select 1 from public.cribwise_listings l where l.id=p_listing_id)
    then raise exception 'Property unavailable'; end if;
  if p_property_id is not null and not exists(
    select 1 from public.cribwise_properties p where p.id=p_property_id
  ) then raise exception 'Canonical property unavailable'; end if;
  select coalesce(array_agg(value),array[]::text[]) into categories
  from jsonb_array_elements_text(coalesce(p_preferences->'categories','[]'::jsonb)) as values(value);
  if array_length(categories,1) is null then categories:=array[]::text[]; end if;
  if not (categories<@array['price','availability','viewing','pulse','significant']::text[])
    then raise exception 'Invalid watch categories'; end if;
  frequency:=coalesce(p_preferences->>'frequency','daily');
  if frequency not in ('immediate','daily','weekly') then raise exception 'Invalid watch frequency'; end if;
  muted:=coalesce((p_preferences->>'muted')::boolean,false);
  perform pg_advisory_xact_lock(hashtextextended(who::text,109));
  select * into idem from public.cribwise_property_watches
    where account_id=who and idempotency_key=p_idempotency_key;
  if found then
    return public.cribwise_property_watch(idem.listing_id);
  end if;
  insert into public.cribwise_property_watches(
    account_id,property_id,listing_id,idempotency_key,categories,frequency,muted,active
  ) values(who,p_property_id,p_listing_id,p_idempotency_key,categories,frequency,muted,true)
  on conflict(account_id,listing_id) do update set
    property_id=excluded.property_id,
    categories=excluded.categories,
    frequency=excluded.frequency,
    muted=excluded.muted,
    active=true,
    idempotency_key=excluded.idempotency_key;
  return public.cribwise_property_watch(p_listing_id);
end $$;

create function public.cribwise_property_watch(p_listing_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((
    select jsonb_build_object(
      'listingId',w.listing_id,'propertyId',w.property_id,'categories',w.categories,
      'frequency',w.frequency,'muted',w.muted,'active',w.active,'version',w.version
    )
    from public.cribwise_property_watches w
    where w.account_id=auth.uid() and w.listing_id=p_listing_id
  ),'null'::jsonb)
$$;

create function public.cribwise_unwatch_property(p_listing_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  delete from public.cribwise_property_watches
    where account_id=auth.uid() and listing_id=p_listing_id;
  if not found then raise exception 'Watch unavailable'; end if;
end $$;

revoke all on function public.save_cribwise_property_watch(uuid,uuid,uuid,jsonb),
  public.cribwise_property_watch(uuid),
  public.cribwise_unwatch_property(uuid) from public,anon;
grant execute on function public.save_cribwise_property_watch(uuid,uuid,uuid,jsonb),
  public.cribwise_property_watch(uuid),
  public.cribwise_unwatch_property(uuid) to authenticated;

commit;
