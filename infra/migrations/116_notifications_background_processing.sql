begin;

do $$
declare constraint_name text;
begin
  select c.conname into constraint_name
  from pg_constraint c
  where c.conrelid='cribwise_monitoring.notification_preferences'::regclass
    and c.contype='c' and pg_get_constraintdef(c.oid) like '%categories%';
  if constraint_name is not null then
    execute format(
      'alter table cribwise_monitoring.notification_preferences drop constraint %I',
      constraint_name
    );
  end if;
end $$;
alter table cribwise_monitoring.notification_preferences
  add constraint notification_preferences_categories_check
  check(categories <@ array[
    'listing','property','evidence','financial','community','location','preference','comparison','transport',
    'pulse','watching','group','viewing'
  ]::text[]);

do $$
begin
  begin
    alter table private.cribwise_outbox_events drop constraint cribwise_outbox_events_aggregate_type_check;
  exception when undefined_object then null;
  end;
  alter table private.cribwise_outbox_events add constraint cribwise_outbox_events_aggregate_type_check
    check(aggregate_type in (
      'housing_intent','property_status','property_status_media','property_watch','property_event',
      'recommendation','analytics','notification','notification_digest','lifecycle','push'
    ));
end $$;

create table private.cribwise_worker_failures (
  id uuid primary key default gen_random_uuid(),
  worker_name text not null check(length(btrim(worker_name)) between 1 and 80),
  outbox_id uuid,
  aggregate_type text,
  failure_code text,
  created_at timestamptz not null default clock_timestamp()
);
create index cribwise_worker_failure_recent
  on private.cribwise_worker_failures(created_at desc);
alter table private.cribwise_worker_failures enable row level security;
revoke all on private.cribwise_worker_failures from public,anon,authenticated,service_role;

create function private.queue_property_event_outbox()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.enqueue_cribwise_outbox(
    null,'property_event',coalesce(new.property_id,new.listing_id,new.id),'property_event.changed',
    jsonb_build_object(
      'listingId',new.listing_id,'propertyId',new.property_id,'statusId',new.status_id,
      'kind',new.kind,'provenance',new.provenance,'observedAt',new.observed_at
    ),
    new.idempotency_key
  );
  return new;
end $$;
revoke all on function private.queue_property_event_outbox()
  from public,anon,authenticated,service_role;
create trigger property_event_outbox
after insert or update on public.cribwise_property_events
for each row execute function private.queue_property_event_outbox();

create function private.queue_property_share_outbox()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.enqueue_cribwise_outbox(
    new.shared_by,'notification',new.id,'group_property.shared',
    jsonb_build_object(
      'groupId',new.group_id,'listingId',new.listing_id,'propertyId',new.property_id,
      'statusId',new.status_id,'deepLink','/houses'
    ),
    new.idempotency_key
  );
  return new;
end $$;
revoke all on function private.queue_property_share_outbox()
  from public,anon,authenticated,service_role;
create trigger property_share_outbox
after insert or update on public.cribwise_group_property_shares
for each row execute function private.queue_property_share_outbox();

create function private.record_outbox_worker_failure()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='failed' and old.status is distinct from 'failed' then
    insert into private.cribwise_worker_failures(
      worker_name, outbox_id, aggregate_type, failure_code
    ) values('background',new.id,new.aggregate_type,new.failure_code);
  end if;
  return new;
end $$;
revoke all on function private.record_outbox_worker_failure()
  from public,anon,authenticated,service_role;
create trigger outbox_worker_failure
after update on private.cribwise_outbox_events
for each row execute function private.record_outbox_worker_failure();

create function private.reconcile_09e_lifecycle()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  expired integer;
  deliveries integer;
  stale_outbox integer;
begin
  if current_user not in ('kw_backend_worker','kw_retention_worker','postgres')
  then raise exception 'Lifecycle worker unavailable'; end if;
  update public.cribwise_property_statuses
  set state='expired',reason='Default seven-day expiry',updated_at=clock_timestamp()
  where state in ('published','scheduled') and expires_at<=clock_timestamp();
  get diagnostics expired=row_count;
  select cribwise_monitoring.materialize_due_email_deliveries(50) into deliveries;
  select count(*) into stale_outbox
  from private.cribwise_outbox_events
  where status in ('pending','retry','running')
    and scheduled_at<clock_timestamp()-interval '24 hours';
  return jsonb_build_object(
    'expiredStatuses',expired,
    'emailDeliveries',deliveries,
    'staleOutboxEvents',stale_outbox
  );
end $$;
revoke all on function private.reconcile_09e_lifecycle()
  from public,anon,authenticated,service_role;

create function public.cribwise_background_health()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform cribwise_admin.authorize('review');
  select jsonb_build_object(
    'pending',(
      select count(*)::int from private.cribwise_outbox_events
      where status='pending'
    ),
    'retry',(
      select count(*)::int from private.cribwise_outbox_events
      where status='retry'
    ),
    'running',(
      select count(*)::int from private.cribwise_outbox_events
      where status='running'
    ),
    'failed',(
      select count(*)::int from private.cribwise_outbox_events
      where status='failed'
    ),
    'stale',(
      select count(*)::int from private.cribwise_outbox_events
      where status in ('pending','retry','running')
        and scheduled_at<clock_timestamp()-interval '24 hours'
    ),
    'latestFailure',(
      select max(created_at) from private.cribwise_worker_failures
    )
  ) into result;
  return result;
end $$;

revoke all on function public.cribwise_background_health() from public,anon;
grant execute on function public.cribwise_background_health() to authenticated;

revoke all on function private.reconcile_09e_lifecycle() from public,anon,authenticated;
grant execute on function private.reconcile_09e_lifecycle() to kw_backend_worker,kw_retention_worker;

create or replace function cribwise_monitoring.set_notification_preferences(
  p_categories text[],p_email_enabled boolean,p_push_enabled boolean,p_email_frequency text,
  p_quiet_start time,p_quiet_end time,p_timezone text,p_digest_time time,
  p_financial_threshold_percent numeric
) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=(select auth.uid()); result jsonb;
begin
  if who is null or p_categories is null or cardinality(p_categories)>13
    or (select count(distinct value) from unnest(p_categories) value)<>cardinality(p_categories)
    or exists(select 1 from unnest(p_categories) value where value not in (
      'listing','property','evidence','financial','community','location','preference','comparison','transport',
      'pulse','watching','group','viewing'
    ))
    or p_email_frequency not in ('immediate','daily','weekly')
    or ((p_quiet_start is null)<>(p_quiet_end is null))
    or (p_quiet_start is not null and p_quiet_start=p_quiet_end)
    or not exists(select 1 from pg_timezone_names where name=p_timezone)
    or p_digest_time is null or p_financial_threshold_percent not between 1 and 100
  then raise exception 'Invalid notification preferences'; end if;
  insert into cribwise_monitoring.notification_preferences(
    account_id,categories,email_enabled,push_enabled,email_frequency,quiet_start,quiet_end,
    timezone,digest_time,financial_threshold_percent,email_unsubscribe_token,updated_at)
  values(who,p_categories,p_email_enabled,p_push_enabled,p_email_frequency,p_quiet_start,p_quiet_end,
    p_timezone,p_digest_time,p_financial_threshold_percent,
    case when p_email_enabled then gen_random_uuid() end,clock_timestamp())
  on conflict(account_id) do update set categories=excluded.categories,
    email_enabled=excluded.email_enabled,push_enabled=excluded.push_enabled,
    email_frequency=excluded.email_frequency,quiet_start=excluded.quiet_start,
    quiet_end=excluded.quiet_end,timezone=excluded.timezone,digest_time=excluded.digest_time,
    financial_threshold_percent=excluded.financial_threshold_percent,updated_at=clock_timestamp();
  if p_email_enabled then
    update cribwise_monitoring.notification_preferences
      set email_unsubscribe_token=coalesce(email_unsubscribe_token,gen_random_uuid())
      where account_id=who;
  end if;
  select jsonb_build_object(
    'categories',categories,'emailEnabled',email_enabled,'pushEnabled',push_enabled,
    'emailFrequency',email_frequency,'quietStart',quiet_start,'quietEnd',quiet_end,
    'timezone',timezone,'digestTime',digest_time,
    'financialThresholdPercent',financial_threshold_percent)
  into result from cribwise_monitoring.notification_preferences where account_id=who;
  return result;
end $$;
revoke all on function cribwise_monitoring.set_notification_preferences(
  text[],boolean,boolean,text,time,time,text,time,numeric)
  from public,anon,authenticated,service_role;
grant execute on function cribwise_monitoring.set_notification_preferences(
  text[],boolean,boolean,text,time,time,text,time,numeric) to authenticated;

commit;
