begin;

alter table cribwise_monitoring.alerts
  add column title text not null default 'Housing update'
    check(length(title) between 1 and 100),
  add column summary text not null default 'A followed housing update is available.'
    check(length(summary) between 1 and 180),
  add column deep_link text not null default '/notifications'
    check(deep_link in (
      '/houses','/compare','/community','/budget','/register','/my-comparisons','/notifications')),
  add column expires_at timestamptz check(expires_at is null or isfinite(expires_at));

create table cribwise_monitoring.notification_preferences (
  account_id uuid primary key references auth.users(id) on delete cascade,
  categories text[] not null default array[
    'listing','property','evidence','financial','community','location','preference','comparison','transport'
  ]::text[],
  email_enabled boolean not null default false,
  push_enabled boolean not null default false,
  email_frequency text not null default 'immediate'
    check(email_frequency in ('immediate','daily','weekly')),
  quiet_start time,
  quiet_end time,
  timezone text not null default 'UTC',
  digest_time time not null default time '09:00',
  financial_threshold_percent numeric not null default 10
    check(financial_threshold_percent between 1 and 100),
  email_unsubscribe_token uuid unique,
  updated_at timestamptz not null default clock_timestamp(),
  check((quiet_start is null)=(quiet_end is null)),
  check(quiet_start is null or quiet_start<>quiet_end),
  check(categories <@ array[
    'listing','property','evidence','financial','community','location','preference','comparison','transport'
  ]::text[])
);
alter table cribwise_monitoring.notification_preferences enable row level security;
revoke all on cribwise_monitoring.notification_preferences from public,anon,authenticated,service_role;

create table cribwise_monitoring.notification_devices (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  platform text not null check(platform in ('ios','android')),
  device_token text not null check(length(device_token) between 16 and 4096),
  token_fingerprint text not null unique check(token_fingerprint ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  unique(account_id,device_id)
);
create index notification_devices_active on cribwise_monitoring.notification_devices(account_id,last_seen_at desc)
  where revoked_at is null;
alter table cribwise_monitoring.notification_devices enable row level security;
revoke all on cribwise_monitoring.notification_devices from public,anon,authenticated,service_role;

create table cribwise_monitoring.email_deliveries (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  bucket_key text not null check(length(bucket_key) between 1 and 120),
  scheduled_at timestamptz not null check(isfinite(scheduled_at)),
  state text not null default 'pending' check(state in ('pending','queued','sent','cancelled')),
  created_at timestamptz not null default clock_timestamp(),
  sent_at timestamptz,
  unique(account_id,bucket_key),
  check((state='sent')=(sent_at is not null))
);
create index notification_email_due on cribwise_monitoring.email_deliveries(scheduled_at,id)
  where state='pending';
create index notification_email_history on cribwise_monitoring.email_deliveries(account_id,created_at desc);
alter table cribwise_monitoring.email_deliveries enable row level security;
revoke all on cribwise_monitoring.email_deliveries from public,anon,authenticated,service_role;

create table cribwise_monitoring.email_delivery_items (
  delivery_id uuid not null references cribwise_monitoring.email_deliveries(id) on delete cascade,
  alert_id uuid not null unique references cribwise_monitoring.alerts(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key(delivery_id,alert_id)
);
alter table cribwise_monitoring.email_delivery_items enable row level security;
revoke all on cribwise_monitoring.email_delivery_items from public,anon,authenticated,service_role;

alter table cribwise_jobs.queue
  add column notification_delivery_id uuid
    references cribwise_monitoring.email_deliveries(id) on delete cascade;
alter table cribwise_jobs.queue drop constraint queue_job_type_check;
alter table cribwise_jobs.queue drop constraint queue_event_type;
alter table cribwise_jobs.queue
  add constraint queue_job_type_check check(job_type in (
    'resolve_property_identity','refresh_official_records','refresh_location',
    'process_community_observation','recalculate_derived_intelligence','invalidate_insights',
    'process_intelligence_event','deliver_notification_email')),
  add constraint queue_event_type check(
    (job_type='process_intelligence_event')=(event_id is not null)),
  add constraint queue_notification_type check(
    (job_type='deliver_notification_email')=(notification_delivery_id is not null));
create unique index notification_email_job on cribwise_jobs.queue(notification_delivery_id)
  where notification_delivery_id is not null;

create or replace function private.populate_monitor_notification()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  category_name text;
  valid_until timestamptz;
begin
  select e.category,e.provenance->>'validUntil'
    into category_name,valid_until
    from cribwise_monitoring.events e where e.id=new.event_id;
  new.title:=case category_name
    when 'listing' then 'Saved listing update'
    when 'property' then 'Property information changed'
    when 'evidence' then 'Property evidence changed'
    when 'financial' then 'Estimated housing costs changed'
    when 'community' then 'Community observation available'
    when 'location' then 'Location information changed'
    when 'preference' then 'Housing preferences changed'
    when 'comparison' then 'Comparison results changed'
    when 'transport' then 'Transport information changed'
    else 'Housing update' end;
  new.summary:=case category_name
    when 'listing' then 'A followed listing or saved search has a relevant update.'
    when 'property' then 'A followed property has a new reported change.'
    when 'evidence' then 'Evidence for a followed property has changed.'
    when 'financial' then 'A saved monthly cost estimate changed materially.'
    when 'community' then 'A permitted community observation is available.'
    when 'location' then 'Information for a followed location has changed.'
    when 'preference' then 'A saved housing preference has changed.'
    when 'comparison' then 'A saved comparison has a material change.'
    when 'transport' then 'Transport information for a saved destination changed.'
    else 'A followed housing item has changed.' end;
  new.deep_link:=case category_name
    when 'listing' then '/houses'
    when 'property' then '/houses'
    when 'evidence' then '/houses'
    when 'financial' then '/budget'
    when 'community' then '/community'
    when 'location' then '/register'
    when 'preference' then '/register'
    when 'comparison' then '/my-comparisons'
    when 'transport' then '/register'
    else '/notifications' end;
  if valid_until is not null then
    new.expires_at:=valid_until::timestamptz;
  end if;
  return new;
end $$;
revoke all on function private.populate_monitor_notification() from public,anon,authenticated,service_role;
create trigger populate_monitor_notification before insert on cribwise_monitoring.alerts
  for each row execute function private.populate_monitor_notification();

create function private.notification_alert_is_current(p_alert uuid,p_account uuid)
returns boolean language sql security definer set search_path='' as $$
  select exists(
    select 1
    from cribwise_monitoring.alerts a
    join cribwise_monitoring.events e on e.id=a.event_id
    join cribwise_monitoring.subscriptions s on s.id=a.subscription_id
    left join public.cribwise_housing_profiles profile on profile.id=s.profile_id
    where a.id=p_alert and a.account_id=p_account and s.account_id=p_account
      and s.status='active' and s.expires_at>clock_timestamp()
      and (a.expires_at is null or a.expires_at>clock_timestamp())
      and (e.property_id is null or cribwise_monitoring.can_view_property(e.property_id,p_account))
      and (e.group_id is null or exists(select from public.cribwise_group_members m
        where m.group_id=e.group_id and m.user_id=p_account))
      and (s.target_type<>'profile' or
        (profile.account_id=p_account and profile.recommendations_enabled))
      and (e.category<>'community' or exists(
        select 1 from kw_community.extraction_candidates c
        join kw_community.entries ce on ce.id=c.entry_id and ce.state='published'
        join kw_community.processing_permissions perm
          on perm.entry_id=ce.id and perm.account=ce.author
        where e.provenance->>'sourceId' ~*
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          and c.id=(e.provenance->>'sourceId')::uuid
          and perm.purpose='property_intelligence'
          and perm.publish_permission and perm.intelligence_permission
          and perm.withdrawn_at is null))
  )
$$;
revoke all on function private.notification_alert_is_current(uuid,uuid)
  from public,anon,authenticated,service_role;

create or replace function cribwise_monitoring.list_alerts(p_limit integer default 50)
returns table(id uuid,subscription_id uuid,category text,subject_type text,subject_id text,property_id uuid,
  changed_fields text[],occurred_at timestamptz,provenance jsonb,changes jsonb,
  change_status text,created_at timestamptz,read_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or p_limit is null or p_limit not between 1 and 100
    then raise exception 'Invalid alert query'; end if;
  return query
    select a.id,a.subscription_id,e.category,e.subject_type,e.subject_id,e.property_id,
      e.changed_fields,e.occurred_at,e.provenance,e.changes,a.change_status,a.created_at,a.read_at
    from cribwise_monitoring.alerts a
    join cribwise_monitoring.events e on e.id=a.event_id
    join cribwise_monitoring.subscriptions s on s.id=a.subscription_id
    left join cribwise_monitoring.notification_preferences prefs on prefs.account_id=a.account_id
    where a.account_id=auth.uid()
      and (prefs.account_id is null or e.category=any(prefs.categories))
      and private.notification_alert_is_current(a.id,auth.uid())
    order by a.created_at desc,a.id limit p_limit;
end $$;
revoke all on function cribwise_monitoring.list_alerts(integer) from public,anon,authenticated,service_role;

create or replace function cribwise_monitoring.mark_alert_read(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  update cribwise_monitoring.alerts a
    set read_at=coalesce(a.read_at,clock_timestamp())
    where a.id=p_id and a.account_id=auth.uid()
      and private.notification_alert_is_current(a.id,auth.uid());
  if not found then raise exception 'Alert unavailable'; end if;
end $$;
revoke all on function cribwise_monitoring.mark_alert_read(uuid)
  from public,anon,authenticated,service_role;

create function cribwise_monitoring.set_notification_preferences(
  p_categories text[],p_email_enabled boolean,p_push_enabled boolean,p_email_frequency text,
  p_quiet_start time,p_quiet_end time,p_timezone text,p_digest_time time,
  p_financial_threshold_percent numeric
) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=(select auth.uid()); result jsonb;
begin
  if who is null or p_categories is null or cardinality(p_categories)>9
    or (select count(distinct value) from unnest(p_categories) value)<>cardinality(p_categories)
    or exists(select 1 from unnest(p_categories) value where value not in
      ('listing','property','evidence','financial','community','location','preference','comparison','transport'))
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

create function cribwise_monitoring.get_notification_preferences()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'categories',coalesce(p.categories,array[
      'listing','property','evidence','financial','community','location','preference','comparison','transport'
    ]::text[]),
    'emailEnabled',coalesce(p.email_enabled,false),
    'pushEnabled',coalesce(p.push_enabled,false),
    'emailFrequency',coalesce(p.email_frequency,'immediate'),
    'quietStart',p.quiet_start,'quietEnd',p.quiet_end,
    'timezone',coalesce(p.timezone,'UTC'),
    'digestTime',coalesce(p.digest_time,time '09:00'),
    'financialThresholdPercent',coalesce(p.financial_threshold_percent,10))
  from (select auth.uid() as user_id) who
  left join cribwise_monitoring.notification_preferences p on p.account_id=who.user_id
  where who.user_id is not null
$$;
revoke all on function cribwise_monitoring.get_notification_preferences()
  from public,anon,authenticated,service_role;

create function public.get_cribwise_notification_preferences()
returns jsonb language sql stable security definer set search_path='' as $$
  select cribwise_monitoring.get_notification_preferences()
$$;
create function public.set_cribwise_notification_preferences(
  p_categories text[],p_email_enabled boolean,p_push_enabled boolean,p_email_frequency text,
  p_quiet_start time,p_quiet_end time,p_timezone text,p_digest_time time,
  p_financial_threshold_percent numeric
) returns jsonb language sql security definer set search_path='' as $$
  select cribwise_monitoring.set_notification_preferences(
    p_categories,p_email_enabled,p_push_enabled,p_email_frequency,p_quiet_start,p_quiet_end,
    p_timezone,p_digest_time,p_financial_threshold_percent)
$$;
revoke all on function public.get_cribwise_notification_preferences(),
  public.set_cribwise_notification_preferences(text[],boolean,boolean,text,time,time,text,time,numeric)
  from public,anon;
grant execute on function public.get_cribwise_notification_preferences(),
  public.set_cribwise_notification_preferences(text[],boolean,boolean,text,time,time,text,time,numeric)
  to authenticated;

create function public.create_cribwise_email_unsubscribe_token()
returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid:=(select auth.uid()); result uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  insert into cribwise_monitoring.notification_preferences(account_id,email_unsubscribe_token)
    values(who,gen_random_uuid())
  on conflict(account_id) do update set email_unsubscribe_token=
    coalesce(cribwise_monitoring.notification_preferences.email_unsubscribe_token,gen_random_uuid())
  returning email_unsubscribe_token into result;
  return result;
end $$;
create function public.unsubscribe_cribwise_email(p_token uuid)
returns void language sql security definer set search_path='' as $$
  update cribwise_monitoring.notification_preferences
    set email_enabled=false,updated_at=clock_timestamp()
    where email_unsubscribe_token=p_token
$$;
revoke all on function public.create_cribwise_email_unsubscribe_token(),
  public.unsubscribe_cribwise_email(uuid) from public,anon,authenticated;
grant execute on function public.create_cribwise_email_unsubscribe_token()
  to authenticated;
grant execute on function public.unsubscribe_cribwise_email(uuid)
  to anon,authenticated;

create function public.register_cribwise_notification_device(
  p_device_id uuid,p_platform text,p_device_token text
) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid:=(select auth.uid()); result uuid;
begin
  if who is null or p_device_id is null or p_platform not in ('ios','android')
    or p_device_token is null or length(p_device_token) not between 16 and 4096
    or p_device_token ~ '[[:cntrl:]]'
    then raise exception 'Invalid device registration'; end if;
  if not exists(select 1 from cribwise_monitoring.notification_devices d
    where d.account_id=who and d.device_id=p_device_id and d.revoked_at is null)
    and (select count(*) from cribwise_monitoring.notification_devices d
      where d.account_id=who and d.revoked_at is null)>=10
    then raise exception 'Device limit reached'; end if;
  insert into cribwise_monitoring.notification_devices(
    account_id,device_id,platform,device_token,token_fingerprint,last_seen_at,revoked_at)
  values(who,p_device_id,p_platform,p_device_token,md5(p_device_token),clock_timestamp(),null)
  on conflict(account_id,device_id) do update set platform=excluded.platform,
    device_token=excluded.device_token,token_fingerprint=excluded.token_fingerprint,
    last_seen_at=clock_timestamp(),revoked_at=null
  returning id into result;
  return result;
end $$;
create function public.revoke_cribwise_notification_device(p_device_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  update cribwise_monitoring.notification_devices
    set revoked_at=coalesce(revoked_at,clock_timestamp())
    where account_id=auth.uid() and device_id=p_device_id;
end $$;
revoke all on function public.register_cribwise_notification_device(uuid,text,text),
  public.revoke_cribwise_notification_device(uuid) from public,anon;
grant execute on function public.register_cribwise_notification_device(uuid,text,text),
  public.revoke_cribwise_notification_device(uuid) to authenticated;

create function public.set_cribwise_monitor_profile_subscription(p_id uuid,p_status text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or p_status not in ('active','paused') then
    raise exception 'Invalid subscription update'; end if;
  update cribwise_monitoring.subscriptions s set status=p_status,updated_at=clock_timestamp()
    where s.id=p_id and s.account_id=auth.uid() and s.target_type='profile'
      and (p_status<>'active' or (s.expires_at>clock_timestamp() and exists(
        select from public.cribwise_housing_profiles p
        where p.id=s.profile_id and p.account_id=auth.uid() and p.recommendations_enabled)));
  if not found then raise exception 'Subscription unavailable'; end if;
end $$;
revoke all on function public.set_cribwise_monitor_profile_subscription(uuid,text) from public,anon;
grant execute on function public.set_cribwise_monitor_profile_subscription(uuid,text) to authenticated;

create or replace function cribwise_monitoring.record_financial_snapshot(
  p_profile_id uuid,p_scenario_id uuid,p_property_id uuid,p_currency text,
  p_monthly_total_minor bigint,p_cost_inputs jsonb,p_calculation_version text,
  p_observed_at timestamptz default clock_timestamp(),p_valid_until timestamptz default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  profile public.cribwise_housing_profiles;
  previous cribwise_monitoring.financial_snapshots;
  snapshot_id uuid:=gen_random_uuid();
  changed_inputs text[];
  delta_minor bigint;
  change_percent numeric;
  threshold numeric;
  provenance jsonb;
  explanation text;
begin
  select * into profile from public.cribwise_housing_profiles where id=p_profile_id for update;
  if not found or not profile.recommendations_enabled
    or p_currency !~ '^[A-Z]{3}$'
    or p_monthly_total_minor is null or p_monthly_total_minor not between 0 and 9007199254740991
    or jsonb_typeof(p_cost_inputs)<>'object' or pg_column_size(p_cost_inputs)>1800
    or length(btrim(p_calculation_version)) not between 1 and 80
    or p_observed_at is null or not isfinite(p_observed_at)
    or (p_valid_until is not null and p_valid_until<=p_observed_at)
    then raise exception 'Invalid financial snapshot'; end if;
  if (select count(*) from jsonb_each(p_cost_inputs))>20
    or exists(select 1 from jsonb_each(p_cost_inputs) i where length(i.key) not between 1 and 48
      or jsonb_typeof(i.value) in ('object','array')
      or (jsonb_typeof(i.value)='string' and length(i.value#>>'{}')>120))
    then raise exception 'Invalid financial inputs'; end if;
  if p_property_id is not null and not cribwise_monitoring.can_view_property(p_property_id,profile.account_id)
    then raise exception 'Property unavailable'; end if;
  select coalesce(n.financial_threshold_percent,10) into threshold
    from (select 1) seed
    left join cribwise_monitoring.notification_preferences n on n.account_id=profile.account_id;
  perform pg_advisory_xact_lock(hashtext(profile.account_id::text),hashtext(p_scenario_id::text));
  select * into previous from cribwise_monitoring.financial_snapshots f
    where f.owner_id=profile.account_id and f.profile_id=profile.id and f.scenario_id=p_scenario_id
    order by f.created_at desc,f.id desc limit 1 for update;
  insert into cribwise_monitoring.financial_snapshots(
    id,owner_id,profile_id,scenario_id,property_id,calculation_version,currency,
    monthly_total_minor,cost_inputs,observed_at,valid_until)
  values(snapshot_id,profile.account_id,profile.id,p_scenario_id,p_property_id,p_calculation_version,
    p_currency,p_monthly_total_minor,p_cost_inputs,p_observed_at,p_valid_until);
  if previous.id is null or previous.currency<>p_currency then return snapshot_id; end if;

  select coalesce(array_agg(k order by k) filter(
      where previous.cost_inputs->k is distinct from p_cost_inputs->k),'{}')
    into changed_inputs
    from (select key as k from jsonb_each(previous.cost_inputs)
      union select key from jsonb_each(p_cost_inputs)) inputs;
  delta_minor:=p_monthly_total_minor-previous.monthly_total_minor;
  change_percent:=round(abs(delta_minor)::numeric*100/greatest(previous.monthly_total_minor,1),2);
  if delta_minor=0 or change_percent<threshold then return snapshot_id; end if;
  changed_inputs:=changed_inputs[1:12];
  explanation:=format(
    'Calculated monthly total changed by %s minor units %s; monthly change %s%%; changed inputs: %s.',
    delta_minor,p_currency,change_percent,
    coalesce(nullif(array_to_string(changed_inputs,', '),''),'calculated inputs'));
  explanation:=left(explanation,200);
  provenance:=jsonb_build_object('sourceType','calculated','sourceId',snapshot_id,
    'sourceRevision',p_calculation_version,'verification','unknown',
    'observedAt',p_observed_at,'validUntil',p_valid_until);
  perform private.publish_personal_monitor_event('financial',p_scenario_id::text,profile.account_id,
    p_property_id,previous.id::text,snapshot_id::text,
    array['monthly_total','calculation_version']||changed_inputs,provenance,
    jsonb_build_object('profileId',profile.id,'scenarioId',p_scenario_id,
      'previousAmountMinor',previous.monthly_total_minor,'currentAmountMinor',p_monthly_total_minor,
      'monthlyDeltaMinor',delta_minor,'currency',p_currency,'period','month',
      'changePercent',change_percent,'changedInputs',left(array_to_string(changed_inputs,','),180),
      'calculationVersion',p_calculation_version,'previousCalculationVersion',previous.calculation_version,
      'explanation',explanation,'status','updated'));
  return snapshot_id;
end $$;
revoke all on function cribwise_monitoring.record_financial_snapshot(
  uuid,uuid,uuid,text,bigint,jsonb,text,timestamptz,timestamptz)
  from public,anon,authenticated,service_role;

create function private.schedule_notification_delivery(p_account uuid,p_alert uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  pref cribwise_monitoring.notification_preferences;
  alert_category text;
  local_now timestamp;
  local_schedule timestamp;
  digest_offset interval;
  scheduled timestamptz;
  bucket text;
  delivery uuid;
  batch integer;
begin
  select * into pref from cribwise_monitoring.notification_preferences
    where account_id=p_account;
  if not found or not pref.email_enabled then return; end if;
  select e.category into alert_category from cribwise_monitoring.alerts a
    join cribwise_monitoring.events e on e.id=a.event_id
    where a.id=p_alert;
  if alert_category is null or not alert_category=any(pref.categories)
    or not private.notification_alert_is_current(p_alert,p_account) then return; end if;
  local_now:=clock_timestamp() at time zone pref.timezone;
  digest_offset:=make_interval(
    hours=>extract(hour from pref.digest_time)::integer,
    mins=>extract(minute from pref.digest_time)::integer,
    secs=>extract(second from pref.digest_time));
  if pref.email_frequency='immediate' then
    bucket:='immediate:'||alert_category||':'||
      floor(extract(epoch from clock_timestamp())/300)::bigint::text;
    scheduled:=clock_timestamp();
    select greatest(scheduled,max(d.sent_at+interval '5 minutes')) into scheduled
      from cribwise_monitoring.email_deliveries d
      join cribwise_monitoring.email_delivery_items i on i.delivery_id=d.id
      join cribwise_monitoring.alerts a on a.id=i.alert_id
      join cribwise_monitoring.events e on e.id=a.event_id
      where d.account_id=p_account and d.state='sent' and d.sent_at>clock_timestamp()-interval '5 minutes'
        and e.category=alert_category;
  elsif pref.email_frequency='daily' then
    bucket:='daily:'||to_char(local_now::date,'YYYY-MM-DD');
    local_schedule:=date_trunc('day',local_now)+digest_offset;
    if local_schedule<=local_now then local_schedule:=local_schedule+interval '1 day'; end if;
    scheduled:=local_schedule at time zone pref.timezone;
  else
    bucket:='weekly:'||to_char(date_trunc('week',local_now)::date,'YYYY-MM-DD');
    local_schedule:=date_trunc('week',local_now)+digest_offset;
    if local_schedule<=local_now then local_schedule:=local_schedule+interval '1 week'; end if;
    scheduled:=local_schedule at time zone pref.timezone;
  end if;
  if pref.quiet_start is not null then
    local_schedule:=scheduled at time zone pref.timezone;
    if pref.quiet_start<pref.quiet_end then
      if local_schedule::time>=pref.quiet_start and local_schedule::time<pref.quiet_end then
        scheduled:=(date_trunc('day',local_schedule)+
          make_interval(hours=>extract(hour from pref.quiet_end)::integer,
            mins=>extract(minute from pref.quiet_end)::integer,
            secs=>extract(second from pref.quiet_end))) at time zone pref.timezone;
      end if;
    elsif local_schedule::time>=pref.quiet_start then
      scheduled:=(date_trunc('day',local_schedule)+interval '1 day'+
        make_interval(hours=>extract(hour from pref.quiet_end)::integer,
          mins=>extract(minute from pref.quiet_end)::integer,
          secs=>extract(second from pref.quiet_end)))
        at time zone pref.timezone;
    elsif local_schedule::time<pref.quiet_end then
      scheduled:=(date_trunc('day',local_schedule)+
        make_interval(hours=>extract(hour from pref.quiet_end)::integer,
          mins=>extract(minute from pref.quiet_end)::integer,
          secs=>extract(second from pref.quiet_end))) at time zone pref.timezone;
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtext(p_account::text),hashtext(bucket));
  select d.id into delivery from cribwise_monitoring.email_deliveries d
    where d.account_id=p_account and d.bucket_key=bucket and d.state='pending'
      and (select count(*) from cribwise_monitoring.email_delivery_items i
        where i.delivery_id=d.id)<25
    for update;
  if delivery is null then
    select coalesce(max((substring(d.bucket_key from 'batch:([0-9]+)$'))::integer),0)+1
      into batch from cribwise_monitoring.email_deliveries d
      where d.account_id=p_account and d.bucket_key like bucket||':batch:%';
    if exists(select from cribwise_monitoring.email_deliveries d
      where d.account_id=p_account and d.bucket_key=bucket) then
      bucket:=bucket||':batch:'||batch;
    end if;
    insert into cribwise_monitoring.email_deliveries(account_id,bucket_key,scheduled_at)
      values(p_account,bucket,scheduled) returning id into delivery;
  end if;
  insert into cribwise_monitoring.email_delivery_items(delivery_id,alert_id)
    values(delivery,p_alert) on conflict(alert_id) do nothing;
end $$;
revoke all on function private.schedule_notification_delivery(uuid,uuid)
  from public,anon,authenticated,service_role;
create function private.queue_monitor_notification_delivery()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.schedule_notification_delivery(new.account_id,new.id);
  return new;
end $$;
revoke all on function private.queue_monitor_notification_delivery()
  from public,anon,authenticated,service_role;
create trigger queue_monitor_notification_delivery after insert on cribwise_monitoring.alerts
  for each row execute function private.queue_monitor_notification_delivery();

create function cribwise_monitoring.materialize_due_email_deliveries(p_limit integer default 20)
returns integer language plpgsql security definer set search_path='' as $$
declare affected integer;
begin
  if p_limit is null or p_limit not between 1 and 50 then raise exception 'Invalid delivery batch'; end if;
  with due as (
    select d.id from cribwise_monitoring.email_deliveries d
    where d.state='pending' and d.scheduled_at<=clock_timestamp()
    order by d.scheduled_at,d.id limit p_limit for update skip locked
  ), queued as (
    update cribwise_monitoring.email_deliveries d set state='queued'
      from due where d.id=due.id returning d.id
  )
  insert into cribwise_jobs.queue(job_type,notification_delivery_id,processing_version,
    idempotency_key,priority,max_attempts,backoff_seconds,scheduled_at)
  select 'deliver_notification_email',q.id,'notification-email-v1',q.id,40,5,30,clock_timestamp()
    from queued q
  on conflict(notification_delivery_id) where notification_delivery_id is not null do nothing;
  get diagnostics affected=row_count;
  return affected;
end $$;
revoke all on function cribwise_monitoring.materialize_due_email_deliveries(integer)
  from public,anon,authenticated,service_role;

create function cribwise_monitoring.prepare_notification_email(p_delivery uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  delivery cribwise_monitoring.email_deliveries;
  pref cribwise_monitoring.notification_preferences;
  recipient text;
  token uuid;
  items jsonb;
begin
  select * into delivery from cribwise_monitoring.email_deliveries
    where id=p_delivery and state='queued' for update;
  if not found then return null; end if;
  select * into pref from cribwise_monitoring.notification_preferences
    where account_id=delivery.account_id;
  select u.email,pref.email_unsubscribe_token into recipient,token
    from auth.users u where u.id=delivery.account_id and u.confirmed_at is not null;
  if recipient is null or token is null or not pref.email_enabled then
    update cribwise_monitoring.email_deliveries set state='cancelled' where id=delivery.id;
    return null;
  end if;
  select jsonb_agg(jsonb_build_object('category',e.category,'title',a.title,'summary',a.summary,
      'deepLink',a.deep_link,'occurredAt',e.occurred_at)
      order by e.occurred_at desc,a.id)
    into items
    from cribwise_monitoring.email_delivery_items i
    join cribwise_monitoring.alerts a on a.id=i.alert_id
    join cribwise_monitoring.events e on e.id=a.event_id
    where i.delivery_id=delivery.id
      and e.category=any(pref.categories)
      and private.notification_alert_is_current(a.id,delivery.account_id);
  if coalesce(jsonb_array_length(items),0)=0
    or (select count(*) from cribwise_monitoring.email_deliveries d
      where d.account_id=delivery.account_id and d.state in ('queued','sent')
        and d.created_at>clock_timestamp()-interval '24 hours')>20 then
    update cribwise_monitoring.email_deliveries set state='cancelled' where id=delivery.id;
    return null;
  end if;
  return jsonb_build_object(
    'deliveryId',delivery.id,'idempotencyKey',delivery.id::text,
    'to',recipient,'subject','Your Kribwise housing updates',
    'notifications',items,'unsubscribeToken',token,
    'managePath','/notifications',
    'unsubscribePath','/notifications/unsubscribe?token='||token::text);
end $$;
revoke all on function cribwise_monitoring.prepare_notification_email(uuid)
  from public,anon,authenticated,service_role;

create function cribwise_monitoring.complete_notification_email(p_delivery uuid)
returns void language plpgsql security definer set search_path='' as $$
declare target cribwise_monitoring.email_deliveries;
begin
  select * into target from cribwise_monitoring.email_deliveries
    where id=p_delivery and state='queued' for update;
  if not found then return; end if;
  if exists(select 1 from cribwise_monitoring.notification_preferences p
    where p.account_id=target.account_id and p.email_enabled)
    and exists(select from cribwise_monitoring.email_delivery_items i
      join cribwise_monitoring.alerts a on a.id=i.alert_id
      where i.delivery_id=target.id
        and private.notification_alert_is_current(a.id,target.account_id)) then
    update cribwise_monitoring.email_deliveries
      set state='sent',sent_at=clock_timestamp() where id=target.id;
  else
    update cribwise_monitoring.email_deliveries set state='cancelled' where id=target.id;
  end if;
end $$;
revoke all on function cribwise_monitoring.complete_notification_email(uuid)
  from public,anon,authenticated,service_role;

drop function cribwise_jobs.claim(text[],integer);
create function cribwise_jobs.claim(p_types text[],p_limit integer)
returns table(id uuid,job_type text,scope_id uuid,property_id uuid,observation_id uuid,event_id uuid,
  notification_delivery_id uuid,processing_version text,idempotency_key uuid,attempts integer,
  lease_token uuid,lease_until timestamptz)
language plpgsql security definer set search_path='' as $$
declare
  expired record;
  slots integer;
begin
  if current_setting('transaction_isolation')<>'read committed' or p_limit is null or p_limit not between 1 and 4
    or coalesce(cardinality(p_types),0) not between 1 and 8 then raise exception 'Invalid claim'; end if;
  perform pg_advisory_xact_lock(311,1);
  for expired in select q.id,q.lease_token from cribwise_jobs.queue q
    where q.status='running' and q.lease_until<=clock_timestamp()
    order by q.lease_until limit 4 for update skip locked
  loop
    perform cribwise_jobs.settle(expired.id,expired.lease_token,'lease_expired');
  end loop;
  select 4-count(*) into slots from cribwise_jobs.queue q where q.status='running';
  if slots<=0 then return; end if;
  return query
  with due as (
    select q.id from cribwise_jobs.queue q
    where q.status in ('queued','retry') and q.scheduled_at<=statement_timestamp()
      and q.job_type=any(p_types)
    order by q.priority desc,q.scheduled_at,q.id
    limit least(slots,p_limit) for update skip locked
  )
  update cribwise_jobs.queue q set status='running',attempts=q.attempts+1,
    lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '30 seconds',
    updated_at=clock_timestamp()
  from due where q.id=due.id
  returning q.id,q.job_type,q.scope_id,q.property_id,q.observation_id,q.event_id,
    q.notification_delivery_id,q.processing_version,q.idempotency_key,q.attempts,q.lease_token,q.lease_until;
end $$;
revoke all on function cribwise_jobs.claim(text[],integer) from public,anon,authenticated,service_role;

create function public.prepare_cribwise_notification_email(p_delivery uuid)
returns jsonb language sql security definer set search_path='' as $$
  select cribwise_monitoring.prepare_notification_email(p_delivery)
$$;
create function public.complete_cribwise_notification_email(p_delivery uuid)
returns void language sql security definer set search_path='' as $$
  select cribwise_monitoring.complete_notification_email(p_delivery)
$$;
revoke all on function public.prepare_cribwise_notification_email(uuid),
  public.complete_cribwise_notification_email(uuid) from public,anon,authenticated;
grant execute on function public.prepare_cribwise_notification_email(uuid),
  public.complete_cribwise_notification_email(uuid) to service_role;
grant usage on schema cribwise_jobs,cribwise_monitoring to service_role;
grant execute on function cribwise_jobs.claim(text[],integer),
  cribwise_jobs.settle(uuid,uuid,text),
  cribwise_monitoring.materialize_due_email_deliveries(integer),
  cribwise_monitoring.prepare_notification_email(uuid),
  cribwise_monitoring.complete_notification_email(uuid) to service_role;

create or replace function public.list_cribwise_monitor_alerts(p_limit integer default 50)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object(
      'matchResult',private_result.match_result,'title',notification.title,
      'summary',notification.summary,'deep_link',notification.deep_link)
    order by a.created_at desc,a.id),'[]'::jsonb)
  from cribwise_monitoring.list_alerts(p_limit) a
  join cribwise_monitoring.alerts private_result on private_result.id=a.id
  join cribwise_monitoring.alerts notification on notification.id=a.id
$$;
revoke all on function public.list_cribwise_monitor_alerts(integer) from public,anon;
grant execute on function public.list_cribwise_monitor_alerts(integer) to authenticated;

commit;
