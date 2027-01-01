begin;

create table private.cribwise_operational_snapshots (
  id uuid primary key default gen_random_uuid(),
  checked_at timestamptz not null default clock_timestamp(),
  outbox_pending integer not null default 0 check(outbox_pending>=0),
  outbox_retry integer not null default 0 check(outbox_retry>=0),
  outbox_running integer not null default 0 check(outbox_running>=0),
  outbox_failed integer not null default 0 check(outbox_failed>=0),
  worker_failures_24h integer not null default 0 check(worker_failures_24h>=0),
  media_processing integer not null default 0 check(media_processing>=0),
  media_failed integer not null default 0 check(media_failed>=0),
  notification_pending integer not null default 0 check(notification_pending>=0),
  notification_failed integer not null default 0 check(notification_failed>=0),
  analytics_rows_24h integer not null default 0 check(analytics_rows_24h>=0)
);
create index cribwise_operational_snapshot_recent
  on private.cribwise_operational_snapshots(checked_at desc);
alter table private.cribwise_operational_snapshots enable row level security;
revoke all on private.cribwise_operational_snapshots
  from public,anon,authenticated,service_role;

create function private.capture_cribwise_operational_snapshot()
returns uuid language plpgsql security definer set search_path='' as $$
declare snapshot_id uuid;
begin
  if current_user not in ('kw_backend_worker','kw_retention_worker','postgres')
  then raise exception 'Operational worker unavailable'; end if;
  insert into private.cribwise_operational_snapshots(
    outbox_pending,outbox_retry,outbox_running,outbox_failed,worker_failures_24h,
    media_processing,media_failed,notification_pending,notification_failed,analytics_rows_24h
  )
  select
    (select count(*)::int from private.cribwise_outbox_events where status='pending'),
    (select count(*)::int from private.cribwise_outbox_events where status='retry'),
    (select count(*)::int from private.cribwise_outbox_events where status='running'),
    (select count(*)::int from private.cribwise_outbox_events where status='failed'),
    (select count(*)::int from private.cribwise_worker_failures
      where created_at>clock_timestamp()-interval '24 hours'),
    (select count(*)::int from public.cribwise_property_status_media
      where processing_state='processing'),
    (select count(*)::int from public.cribwise_property_status_media
      where processing_state='failed'),
    (select count(*)::int from cribwise_monitoring.email_deliveries
      where state in ('pending','queued')),
    (select count(*)::int from cribwise_monitoring.email_deliveries
      where state='cancelled'),
    (select count(*)::int from public.cribwise_professional_analytics_daily
      where updated_at>clock_timestamp()-interval '24 hours')
  returning id into snapshot_id;
  return snapshot_id;
end $$;
revoke all on function private.capture_cribwise_operational_snapshot()
  from public,anon,authenticated,service_role;
grant execute on function private.capture_cribwise_operational_snapshot()
  to kw_backend_worker,kw_retention_worker;

create function public.cribwise_operational_readiness()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform cribwise_admin.authorize('review');
  select jsonb_build_object(
    'checkedAt',clock_timestamp(),
    'outbox',jsonb_build_object(
      'pending',(select count(*)::int from private.cribwise_outbox_events where status='pending'),
      'retry',(select count(*)::int from private.cribwise_outbox_events where status='retry'),
      'running',(select count(*)::int from private.cribwise_outbox_events where status='running'),
      'failed',(select count(*)::int from private.cribwise_outbox_events where status='failed')
    ),
    'media',jsonb_build_object(
      'processing',(select count(*)::int from public.cribwise_property_status_media where processing_state='processing'),
      'failed',(select count(*)::int from public.cribwise_property_status_media where processing_state='failed')
    ),
    'notifications',jsonb_build_object(
      'pending',(select count(*)::int from cribwise_monitoring.email_deliveries where state in ('pending','queued')),
      'cancelled',(select count(*)::int from cribwise_monitoring.email_deliveries where state='cancelled')
    ),
    'analyticsRows24h',(select count(*)::int
      from public.cribwise_professional_analytics_daily
      where updated_at>clock_timestamp()-interval '24 hours')
  ) into result;
  return result;
end $$;
revoke all on function public.cribwise_operational_readiness()
  from public,anon,authenticated;
grant execute on function public.cribwise_operational_readiness()
  to authenticated;

commit;
