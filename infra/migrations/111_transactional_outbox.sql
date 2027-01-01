begin;

do $$
begin
  begin
    create role kw_backend_worker nologin noinherit;
  exception when duplicate_object then null;
  end;
end $$;

create table private.cribwise_outbox_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references auth.users(id) on delete set null,
  aggregate_type text not null check(aggregate_type in (
    'housing_intent','property_status','property_watch','property_event','analytics','notification'
  )),
  aggregate_id uuid not null,
  event_type text not null check(length(btrim(event_type)) between 1 and 160),
  payload jsonb not null check(jsonb_typeof(payload)='object' and pg_column_size(payload)<=16384),
  status text not null default 'pending' check(status in ('pending','running','retry','succeeded','failed')),
  attempts integer not null default 0 check(attempts between 0 and 16),
  max_attempts integer not null default 8 check(max_attempts between 1 and 16),
  scheduled_at timestamptz not null default clock_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  idempotency_key uuid not null,
  failure_code text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(aggregate_type,aggregate_id,event_type,idempotency_key),
  check((status='running')=(lease_token is not null and lease_until is not null)),
  check(status<>'running' or lease_until>created_at)
);
create index cribwise_outbox_due
  on private.cribwise_outbox_events(status,scheduled_at,id)
  where status in ('pending','retry');
create index cribwise_outbox_account
  on private.cribwise_outbox_events(account_id,created_at desc);
alter table private.cribwise_outbox_events enable row level security;
revoke all on private.cribwise_outbox_events from public,anon,authenticated,service_role;

create function private.enqueue_cribwise_outbox(
  p_account uuid,p_aggregate_type text,p_aggregate_id uuid,p_event_type text,
  p_payload jsonb,p_idempotency_key uuid
) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  insert into private.cribwise_outbox_events(
    account_id,aggregate_type,aggregate_id,event_type,payload,idempotency_key
  ) values(p_account,p_aggregate_type,p_aggregate_id,p_event_type,p_payload,p_idempotency_key)
  on conflict(aggregate_type,aggregate_id,event_type,idempotency_key) do nothing
  returning id into result;
  if result is null then
    select id into result from private.cribwise_outbox_events
      where aggregate_type=p_aggregate_type and aggregate_id=p_aggregate_id
        and event_type=p_event_type and idempotency_key=p_idempotency_key;
  end if;
  return result;
end $$;
revoke all on function private.enqueue_cribwise_outbox(uuid,text,uuid,text,jsonb,uuid)
  from public,anon,authenticated,service_role;

create function private.queue_housing_intent_outbox()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.enqueue_cribwise_outbox(
    new.account_id,'housing_intent',new.id,'housing_intent.changed',
    jsonb_build_object('state',new.state,'version',new.version,'groupId',new.group_id),
    gen_random_uuid()
  );
  return new;
end $$;
revoke all on function private.queue_housing_intent_outbox()
  from public,anon,authenticated,service_role;
create trigger housing_intent_outbox
after insert or update on public.cribwise_housing_intents
for each row execute function private.queue_housing_intent_outbox();

create function private.queue_property_status_outbox()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.enqueue_cribwise_outbox(
    new.publisher_account,'property_status',new.id,
    'property_status.'||new.state,
    jsonb_build_object(
      'listingId',new.listing_id,'propertyId',new.property_id,
      'category',new.category,'state',new.state,'expiresAt',new.expires_at
    ),
    gen_random_uuid()
  );
  return new;
end $$;
revoke all on function private.queue_property_status_outbox()
  from public,anon,authenticated,service_role;
create trigger property_status_outbox
after insert or update on public.cribwise_property_statuses
for each row execute function private.queue_property_status_outbox();

create function private.queue_property_watch_outbox()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.enqueue_cribwise_outbox(
    new.account_id,'property_watch',new.listing_id,'property_watch.changed',
    jsonb_build_object(
      'listingId',new.listing_id,'propertyId',new.property_id,
      'active',new.active,'muted',new.muted,'frequency',new.frequency
    ),
    gen_random_uuid()
  );
  return new;
end $$;
revoke all on function private.queue_property_watch_outbox()
  from public,anon,authenticated,service_role;
create trigger property_watch_outbox
after insert or update on public.cribwise_property_watches
for each row execute function private.queue_property_watch_outbox();

create function private.cribwise_outbox_claim(p_types text[],p_limit integer)
returns table(id uuid,aggregate_type text,aggregate_id uuid,event_type text,payload jsonb,
  attempts integer,lease_token uuid,lease_until timestamptz)
language plpgsql security definer set search_path='' as $$
declare
  expired record;
begin
  if current_user<> 'kw_backend_worker' or p_limit not between 1 and 20
    or coalesce(cardinality(p_types),0)<1 or coalesce(cardinality(p_types),0)>20
    then raise exception 'Worker claim unavailable'; end if;
  perform pg_advisory_xact_lock(109,1);
  for expired in
    select e.id,e.lease_token from private.cribwise_outbox_events e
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
  returning e.id,e.aggregate_type,e.aggregate_id,e.event_type,e.payload,e.attempts,e.lease_token,e.lease_until;
end $$;

create function private.cribwise_outbox_settle(p_id uuid,p_token uuid,p_outcome text)
returns text language plpgsql security definer set search_path='' as $$
declare event private.cribwise_outbox_events;
begin
  if current_user<> 'kw_backend_worker'
    or p_outcome not in ('success','transient','permanent','lease_expired')
    then raise exception 'Worker settlement unavailable'; end if;
  select * into event from private.cribwise_outbox_events
    where id=p_id and lease_token=p_token and status='running' for update;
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

revoke all on function private.cribwise_outbox_claim(text[],integer),
  private.cribwise_outbox_settle(uuid,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function private.cribwise_outbox_claim(text[],integer),
  private.cribwise_outbox_settle(uuid,uuid,text) to kw_backend_worker;
grant execute on function public.cribwise_expire_property_statuses() to kw_backend_worker;

commit;
