begin;

do $$
begin
  begin
    create role kw_retention_worker nologin noinherit;
  exception when duplicate_object then null;
  end;
end $$;

create table private.cribwise_retention_policies (
  aggregate_type text primary key check(aggregate_type in (
    'housing_intent','property_status','property_watch','property_event','analytics','notification','outbox'
  )),
  retain_days integer not null check(retain_days between 1 and 3650),
  action text not null check(action in ('delete','archive','purge_media','expire')),
  updated_at timestamptz not null default clock_timestamp()
);
alter table private.cribwise_retention_policies enable row level security;
revoke all on private.cribwise_retention_policies from public,anon,authenticated,service_role;

insert into private.cribwise_retention_policies(aggregate_type,retain_days,action) values
  ('housing_intent',365,'archive'),
  ('property_status',30,'purge_media'),
  ('property_watch',365,'delete'),
  ('property_event',365,'delete'),
  ('analytics',365,'delete'),
  ('notification',180,'delete'),
  ('outbox',30,'delete');

create function private.cribwise_apply_phase09_retention(p_dry_run boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  intent_count integer:=0;
  status_count integer:=0;
  watch_count integer:=0;
  outbox_count integer:=0;
  analytics_count integer:=0;
begin
  if current_user not in ('kw_retention_worker','postgres') then raise exception 'Retention worker unavailable'; end if;
  select count(*) into intent_count
  from public.cribwise_housing_intents i
  where i.state='archived' and i.updated_at<
    clock_timestamp()-((select retain_days from private.cribwise_retention_policies where aggregate_type='housing_intent')||' days')::interval;
  select count(*) into status_count
  from public.cribwise_property_statuses s
  where s.state in ('expired','withdrawn','restricted','archived') and s.updated_at<
    clock_timestamp()-((select retain_days from private.cribwise_retention_policies where aggregate_type='property_status')||' days')::interval;
  select count(*) into watch_count
  from public.cribwise_property_watches w
  where w.updated_at<
    clock_timestamp()-((select retain_days from private.cribwise_retention_policies where aggregate_type='property_watch')||' days')::interval;
  select count(*) into outbox_count
  from private.cribwise_outbox_events o
  where o.status='succeeded' and o.updated_at<
    clock_timestamp()-((select retain_days from private.cribwise_retention_policies where aggregate_type='outbox')||' days')::interval;
  select count(*) into analytics_count
  from public.cribwise_professional_analytics_daily a
  where a.day<
    clock_timestamp()-((select retain_days from private.cribwise_retention_policies where aggregate_type='analytics')||' days')::interval;
  if not p_dry_run then
    delete from public.cribwise_property_watches w
      where w.updated_at<
        clock_timestamp()-((select retain_days from private.cribwise_retention_policies where aggregate_type='property_watch')||' days')::interval;
    delete from public.cribwise_property_status_media m
      using public.cribwise_property_statuses s
      where m.status_id=s.id and s.state in ('expired','withdrawn','restricted','archived')
        and s.updated_at<
          clock_timestamp()-((select retain_days from private.cribwise_retention_policies where aggregate_type='property_status')||' days')::interval;
    delete from private.cribwise_outbox_events o
      where o.status='succeeded' and o.updated_at<
        clock_timestamp()-((select retain_days from private.cribwise_retention_policies where aggregate_type='outbox')||' days')::interval;
    delete from public.cribwise_professional_analytics_daily a
      where a.day<
        clock_timestamp()-((select retain_days from private.cribwise_retention_policies where aggregate_type='analytics')||' days')::interval;
  end if;
  return jsonb_build_object(
    'dryRun',p_dry_run,'housingIntents',intent_count,'propertyStatuses',status_count,
    'propertyWatches',watch_count,'outboxEvents',outbox_count,'analyticsRows',analytics_count
  );
end $$;

revoke all on function private.cribwise_apply_phase09_retention(boolean)
  from public,anon,authenticated,service_role;
grant execute on function private.cribwise_apply_phase09_retention(boolean) to kw_retention_worker;
grant execute on function public.cribwise_expire_property_statuses() to kw_retention_worker;

commit;
