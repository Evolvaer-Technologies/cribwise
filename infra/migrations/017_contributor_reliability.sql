begin;

-- KW-809: private, auditable category reliability.
-- New accounts receive a neutral score. No likes, subscriptions or demographics are inputs.
create table kw_community.reliability_profiles (
  account uuid not null references auth.users on delete cascade,
  category text not null check(category in (
    'Property viewing','Current resident experience','Former resident experience',
    'Household expense report','Neighbourhood experience','Transport experience',
    'Property information correction','General')),
  score integer not null default 50 check(score between 0 and 100),
  version integer not null default 1 check(version>0),
  reviewed_at timestamptz,
  correction_revision integer not null default 0 check(correction_revision>=0),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(account,category)
);
create table kw_community.reliability_events (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  category text not null,
  event_type text not null check(event_type in (
    'confirmed_observation','independent_corroboration','accepted_correction',
    'valid_supporting_evidence','confirmed_inaccurate','duplicate_or_manipulated',
    'moderation_outcome','review_correction')),
  entry_id uuid references kw_community.entries on delete set null,
  source_reference text check(source_reference is null or
    (length(source_reference)>=1 and length(source_reference)<=500)),
  delta integer not null check(delta between -20 and 20),
  score_before integer not null check(score_before between 0 and 100),
  score_after integer not null check(score_after between 0 and 100),
  score_version integer not null check(score_version>0),
  status text not null default 'active'
    check(status in ('active','disputed','corrected','superseded')),
  reviewed_by uuid references auth.users on delete set null,
  review_reason text check(review_reason is null or length(btrim(review_reason)) between 1 and 600),
  correction_of uuid references kw_community.reliability_events(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key(account,category) references kw_community.reliability_profiles(account,category) on delete cascade
);
create index reliability_event_account on kw_community.reliability_events(account,category,created_at desc);
create index reliability_event_entry on kw_community.reliability_events(entry_id,created_at desc);
create table kw_community.reliability_versions (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  category text not null,
  version integer not null check(version>0),
  score integer not null check(score between 0 and 100),
  rationale text not null check(length(btrim(rationale)) between 1 and 600),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique(account,category,version),
  foreign key(account,category) references kw_community.reliability_profiles(account,category) on delete cascade
);
revoke all on kw_community.reliability_profiles,kw_community.reliability_events,
  kw_community.reliability_versions from public,anon,authenticated;
alter table kw_community.reliability_profiles enable row level security;
alter table kw_community.reliability_events enable row level security;
alter table kw_community.reliability_versions enable row level security;

create function kw_community.ensure_reliability(p_account uuid,p_category text) returns void
language plpgsql security definer set search_path='' as $$
begin
  insert into kw_community.reliability_profiles(account,category)
    values(p_account,p_category)
    on conflict(account,category) do nothing;
end $$;
revoke all on function kw_community.ensure_reliability(uuid,text) from public,anon,authenticated;

create function kw_community.apply_reliability_event(
  p_account uuid,p_category text,p_event_type text,p_entry uuid,
  p_reference text,p_delta integer,p_actor uuid,p_reason text default null,
  p_correction_of uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  profile kw_community.reliability_profiles;
  event_id uuid;
  next_score integer;
begin
  if p_category not in (
      'Property viewing','Current resident experience','Former resident experience',
      'Household expense report','Neighbourhood experience','Transport experience',
      'Property information correction','General')
    or p_event_type not in (
      'confirmed_observation','independent_corroboration','accepted_correction',
      'valid_supporting_evidence','confirmed_inaccurate','duplicate_or_manipulated',
      'moderation_outcome','review_correction')
    or p_delta not between -20 and 20
    then raise exception 'Invalid reliability event'; end if;
  perform kw_community.ensure_reliability(p_account,p_category);
  select * into profile from kw_community.reliability_profiles
    where account=p_account and category=p_category for update;
  next_score:=least(100,greatest(0,profile.score+p_delta));
  insert into kw_community.reliability_events(
    account,category,event_type,entry_id,source_reference,delta,
    score_before,score_after,score_version,reviewed_by,review_reason,correction_of)
    values(p_account,p_category,p_event_type,p_entry,p_reference,p_delta,
      profile.score,next_score,profile.version,p_actor,p_reason,p_correction_of)
    returning id into event_id;
  if p_correction_of is not null then
    update kw_community.reliability_events set status='corrected',
      correction_of=p_correction_of
      where id=p_correction_of;
  end if;
  update kw_community.reliability_profiles set
    score=next_score,version=version+1,
    correction_revision=correction_revision+case when p_event_type='review_correction' then 1 else 0 end,
    reviewed_at=clock_timestamp(),updated_at=clock_timestamp()
    where account=p_account and category=p_category;
  insert into kw_community.reliability_versions(
    account,category,version,score,rationale,created_by)
    values(p_account,p_category,profile.version+1,next_score,
      coalesce(p_reason,p_event_type),p_actor);
  return event_id;
end $$;
revoke all on function kw_community.apply_reliability_event(uuid,text,text,uuid,text,integer,uuid,text,uuid)
  from public,anon,authenticated;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v16;
alter function public.cribwise_community_read_v16(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v16;
alter function public.cribwise_community_write_v16(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  who uuid := kw_community.viewer();
  principal_account uuid := (p_query->>'account')::uuid;
  moderator boolean := exists(select from kw_community.members where account=who and moderator);
  result jsonb;
begin
  if p_query->>'tab'='Reliability' then
    if who is null or (principal_account is not null and principal_account<>who and not moderator)
      then raise exception 'Unavailable'; end if;
    principal_account:=coalesce(principal_account,who);
    if moderator then
      return (select coalesce(jsonb_agg(jsonb_build_object(
        'account',p.account,'category',p.category,'score',p.score,'version',p.version,
        'reviewedAt',p.reviewed_at,'correctionRevision',p.correction_revision)
        order by p.category),'[]')
        from kw_community.reliability_profiles p where p.account=principal_account);
    else
      return (select coalesce(jsonb_agg(jsonb_build_object(
        'category',p.category,'score',p.score,'version',p.version,
        'reviewedAt',p.reviewed_at,'correctionRevision',p.correction_revision)
        order by p.category),'[]')
        from kw_community.reliability_profiles p where p.account=principal_account);
    end if;
  end if;
  result:=kw_community.cribwise_community_read_v16(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  op text := p_action->>'op';
  who uuid := kw_community.viewer();
  eid uuid;
  entry kw_community.entries;
  target_account uuid;
  category text;
  event_type text;
  correction uuid;
  delta integer;
  reason text;
begin
  if op='reliability_event' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    target_account:= (p_action->>'account')::uuid;
    category:= coalesce(p_action->>'category','General');
    event_type:= p_action->>'eventType';
    eid:= (p_action->>'entryId')::uuid;
    correction:= (p_action->>'correctionOf')::uuid;
    reason:= p_action->>'reason';
    if target_account is null then raise exception 'Unavailable'; end if;
    delta:=case event_type
      when 'confirmed_observation' then 3
      when 'independent_corroboration' then 5
      when 'accepted_correction' then 2
      when 'valid_supporting_evidence' then 2
      when 'confirmed_inaccurate' then -8
      when 'duplicate_or_manipulated' then -12
      when 'moderation_outcome' then
        case coalesce(p_action->>'outcome','neutral') when 'positive' then 2 when 'negative' then -5 else 0 end
      when 'review_correction' then 0
      else null end;
    if delta is null or (reason is not null and length(btrim(reason)) not between 1 and 600)
      then raise exception 'Invalid reliability event'; end if;
    eid:=kw_community.apply_reliability_event(target_account,category,event_type,eid,
      p_action->>'sourceReference',delta,who,reason,correction);
    return eid;
  end if;
  eid:=kw_community.cribwise_community_write_v16(p_action);
  if op='approve' then
    select * into entry from kw_community.entries where id=eid;
    category:=coalesce((p_action#>>'{structured,category}'), 'General');
    perform kw_community.apply_reliability_event(entry.author,category,
      'confirmed_observation',eid,null,3,who,'Moderator confirmation');
  elsif op='moderate' then
    select * into entry from kw_community.entries where id=eid;
    category:=coalesce((select s.payload->>'category' from kw_community.structured_observations s where s.entry_id=eid),'General');
    if p_action->>'action' in ('reject_intelligence','remove','withdraw_attachment','block_identity') then
      perform kw_community.apply_reliability_event(entry.author,category,
        'moderation_outcome',eid,null,-5,who,'Moderation outcome');
    elsif p_action->>'action'='restore' or p_action->>'action'='lift_block' then
      perform kw_community.apply_reliability_event(entry.author,category,
        'moderation_outcome',eid,null,2,who,'Moderation recovery');
    end if;
  end if;
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
