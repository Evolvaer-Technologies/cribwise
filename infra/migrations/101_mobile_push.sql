begin;
-- Scrub revoked credentials so a shared device can be registered by the next account.
create or replace function public.revoke_cribwise_notification_device(p_device_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  update cribwise_monitoring.notification_devices
    set revoked_at=clock_timestamp(),device_token='revoked-device-token',
      token_fingerprint=replace(id::text,'-','')
    where account_id=auth.uid() and device_id=p_device_id and revoked_at is null;
end $$;
update cribwise_monitoring.notification_devices
  set device_token='revoked-device-token',token_fingerprint=replace(id::text,'-','')
  where revoked_at is not null;

-- Resolve current, opted-in recipients only inside the worker. No private alert text leaves PostgreSQL.
create function private.mobile_push_targets(p_alert uuid)
returns table(platform text,token text,delivery uuid)
language sql security definer set search_path='' as $$
 select d.platform,d.device_token,d.id
 from cribwise_monitoring.alerts a
 join cribwise_monitoring.events e on e.id=a.event_id
 join cribwise_monitoring.notification_preferences p on p.account_id=a.account_id
 join cribwise_monitoring.notification_devices d on d.account_id=a.account_id
 cross join lateral (select (statement_timestamp() at time zone p.timezone)::time as t) localtime_at
 where a.id=p_alert and a.read_at is null and d.revoked_at is null and p.push_enabled
   and e.category=any(p.categories) and a.created_at>=d.created_at
   and a.created_at>clock_timestamp()-interval '1 day'
   and private.notification_alert_is_current(a.id,a.account_id)
   and (p.quiet_start is null or case when p.quiet_start<p.quiet_end
     then (localtime_at.t<p.quiet_start or localtime_at.t>=p.quiet_end)
     else localtime_at.t>=p.quiet_end and localtime_at.t<p.quiet_start end)
 limit 20
$$;
revoke all on function private.mobile_push_targets(uuid) from public,anon,authenticated,service_role;
commit;
