begin;

-- KW-810: voluntary engagement and quiet, quality-focused notifications.
create table kw_community.property_follows (
  account uuid not null references auth.users on delete cascade,
  property_id uuid not null references public.cribwise_properties on delete cascade,
  notifications text not null default 'off'
    check(notifications in ('off','digest','all')),
  created_at timestamptz not null default clock_timestamp(),
  primary key(account,property_id)
);
create table kw_community.helpful_reactions (
  entry_id uuid not null references kw_community.entries on delete cascade,
  account uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key(entry_id,account)
);
create table kw_community.usefulness_reports (
  entry_id uuid not null references kw_community.entries on delete cascade,
  account uuid not null references auth.users on delete cascade,
  useful boolean not null,
  reason text check(reason is null or length(btrim(reason)) between 1 and 300),
  created_at timestamptz not null default clock_timestamp(),
  primary key(entry_id,account)
);
create table kw_community.missing_information (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references kw_community.entries on delete cascade,
  requester uuid not null references auth.users on delete cascade,
  subject text not null check(length(btrim(subject)) between 1 and 200),
  status text not null default 'open'
    check(status in ('open','answered','dismissed')),
  created_at timestamptz not null default clock_timestamp(),
  unique(entry_id,requester,subject)
);
create table kw_community.contribution_reminders (
  account uuid not null references auth.users on delete cascade,
  kind text not null check(kind in ('post_viewing','post_move')),
  enabled boolean not null default false,
  sent_at timestamptz,
  next_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  primary key(account,kind)
);
create table kw_community.notifications (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  kind text not null check(kind in (
    'reply','discussion','property_follow','location_follow','missing_information',
    'post_viewing_reminder','post_move_request','contributor_recognition')),
  entry_id uuid references kw_community.entries on delete cascade,
  property_id uuid references public.cribwise_properties on delete cascade,
  dedupe_key text not null check(length(dedupe_key)<=200),
  title text not null check(length(btrim(title)) between 1 and 200),
  body text not null check(length(btrim(body)) between 1 and 600),
  digest boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique(account,dedupe_key)
);
create table kw_community.contribution_impact (
  account uuid primary key references auth.users on delete cascade,
  useful_reactions integer not null default 0 check(useful_reactions>=0),
  accepted_observations integer not null default 0 check(accepted_observations>=0),
  user_reported_usefulness integer not null default 0 check(user_reported_usefulness>=0),
  missing_information_answered integer not null default 0 check(missing_information_answered>=0),
  updated_at timestamptz not null default clock_timestamp()
);
create index community_property_followers on kw_community.property_follows(property_id,account);
create index community_notification_queue on kw_community.notifications(account,read_at,created_at desc);
revoke all on kw_community.property_follows,kw_community.helpful_reactions,
  kw_community.usefulness_reports,kw_community.missing_information,
  kw_community.contribution_reminders,kw_community.notifications,
  kw_community.contribution_impact from public,anon,authenticated;
alter table kw_community.property_follows enable row level security;
alter table kw_community.helpful_reactions enable row level security;
alter table kw_community.usefulness_reports enable row level security;
alter table kw_community.missing_information enable row level security;
alter table kw_community.contribution_reminders enable row level security;
alter table kw_community.notifications enable row level security;
alter table kw_community.contribution_impact enable row level security;

create function kw_community.enqueue_notification(
  p_account uuid,p_kind text,p_entry uuid,p_property uuid,p_dedupe text,
  p_title text,p_body text,p_digest boolean default false
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  result uuid;
  sent_today integer;
begin
  if p_account is null or p_kind not in (
    'reply','discussion','property_follow','location_follow','missing_information',
    'post_viewing_reminder','post_move_request','contributor_recognition')
    or length(btrim(p_title)) not between 1 and 200
    or length(btrim(p_body)) not between 1 and 600
    then raise exception 'Invalid notification'; end if;
  select count(*) into sent_today from kw_community.notifications
    where account=p_account and created_at>=date_trunc('day',clock_timestamp());
  if sent_today>=8 then return null; end if;
  insert into kw_community.notifications(
    account,kind,entry_id,property_id,dedupe_key,title,body,digest)
    values(p_account,p_kind,p_entry,p_property,p_dedupe,btrim(p_title),btrim(p_body),p_digest)
  on conflict(account,dedupe_key) do nothing
  returning id into result;
  return result;
end $$;
revoke all on function kw_community.enqueue_notification(uuid,text,uuid,uuid,text,text,text,boolean)
  from public,anon,authenticated;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v17;
alter function public.cribwise_community_read_v17(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v17;
alter function public.cribwise_community_write_v17(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  who uuid := kw_community.viewer();
  result jsonb;
  target uuid;
begin
  if p_query->>'tab'='Notifications' then
    if who is null then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',n.id,'kind',n.kind,'entryId',n.entry_id,'propertyId',n.property_id,
      'title',n.title,'body',n.body,'digest',n.digest,'readAt',n.read_at,'createdAt',n.created_at)
      order by n.created_at desc,n.id desc),'[]')
      from (select * from kw_community.notifications n
        where n.account=who
        and (p_query->>'after' is null or n.created_at<(p_query->>'after')::timestamptz)
        order by n.created_at desc,n.id desc limit 20) n);
  elsif p_query->>'tab'='Impact' then
    if who is null then raise exception 'Unavailable'; end if;
    return (select jsonb_build_object(
      'useful_reactions',(select count(*)::int from kw_community.helpful_reactions h
        join kw_community.entries e on e.id=h.entry_id where e.author=who),
      'accepted_observations',coalesce((select i.accepted_observations
        from kw_community.contribution_impact i where i.account=who),0),
      'user_reported_usefulness',(select count(*)::int from kw_community.usefulness_reports u
        join kw_community.entries e on e.id=u.entry_id where e.author=who and u.useful),
      'missing_information_answered',coalesce((select i.missing_information_answered
        from kw_community.contribution_impact i where i.account=who),0),
      'updated_at',clock_timestamp()));
  elsif p_query->>'tab'='PropertyFollow' then
    target:= (p_query->>'propertyId')::uuid;
    if who is null or target is null then raise exception 'Unavailable'; end if;
    return (select coalesce(to_jsonb(f),'{}') from kw_community.property_follows f
      where f.account=who and f.property_id=target);
  end if;
  result:=kw_community.cribwise_community_read_v17(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  op text := p_action->>'op';
  who uuid := kw_community.viewer();
  eid uuid;
  entry kw_community.entries;
  target uuid;
  author uuid;
  property_id uuid;
  helpful boolean;
  existed_helpful boolean;
  previous_useful boolean;
  valid_kind text;
begin
  if op='follow_property' or op='unfollow_property' then
    if who is null then raise exception 'Unavailable'; end if;
    property_id:= (p_action->>'propertyId')::uuid;
    if property_id is null or not exists(select from public.cribwise_properties where id=property_id)
      then raise exception 'Unavailable'; end if;
    if op='follow_property' then
      valid_kind:=coalesce(p_action->>'notifications','off');
      if valid_kind not in ('off','digest','all') then raise exception 'Invalid notification preference'; end if;
      insert into kw_community.property_follows(account,property_id,notifications)
        values(who,property_id,valid_kind)
        on conflict(account,property_id) do update set notifications=excluded.notifications;
    else
      delete from kw_community.property_follows where account=who and property_id=property_id;
    end if;
    return property_id;
  elsif op='helpful' or op='usefulness' then
    if who is null then raise exception 'Unavailable'; end if;
    eid:= (p_action->>'id')::uuid;
    select * into entry from kw_community.entries where id=eid;
    if not found or entry.state not in ('published','draft') then raise exception 'Unavailable'; end if;
    if op='helpful' then
      helpful:=coalesce((p_action->>'enabled')::boolean,false);
      if helpful then
        existed_helpful:=exists(select from kw_community.helpful_reactions
          where entry_id=eid and account=who);
        if not existed_helpful then
          insert into kw_community.helpful_reactions(entry_id,account) values(eid,who);
          insert into kw_community.contribution_impact(account)
            values(entry.author) on conflict(account) do update set useful_reactions=
              least(2147483647,contribution_impact.useful_reactions+1),updated_at=clock_timestamp();
        end if;
      else
        helpful:=exists(select from kw_community.helpful_reactions where entry_id=eid and account=who);
        delete from kw_community.helpful_reactions where entry_id=eid and account=who;
        if helpful then
          insert into kw_community.contribution_impact(account)
            values(entry.author) on conflict(account) do update set useful_reactions=
              greatest(0,contribution_impact.useful_reactions-1),updated_at=clock_timestamp();
        end if;
      end if;
    else
      select u.useful into previous_useful from kw_community.usefulness_reports u
        where u.entry_id=eid and u.account=who;
      if jsonb_typeof(p_action->'useful') is distinct from 'boolean'
        then raise exception 'Invalid usefulness'; end if;
      insert into kw_community.usefulness_reports(entry_id,account,useful,reason)
        values(eid,who,(p_action->>'useful')::boolean,p_action->>'reason')
        on conflict(entry_id,account) do update set useful=excluded.useful,reason=excluded.reason;
      if previous_useful is distinct from (p_action->>'useful')::boolean
        and (p_action->>'useful')::boolean then
        insert into kw_community.contribution_impact(account)
          values(entry.author) on conflict(account) do update set
            user_reported_usefulness=least(2147483647,contribution_impact.user_reported_usefulness+1),
            updated_at=clock_timestamp();
      elsif previous_useful is true and coalesce((p_action->>'useful')::boolean,false)=false then
        insert into kw_community.contribution_impact(account)
          values(entry.author) on conflict(account) do update set
            user_reported_usefulness=greatest(0,contribution_impact.user_reported_usefulness-1),
            updated_at=clock_timestamp();
      end if;
    end if;
    return eid;
  elsif op='missing_information' then
    if who is null or length(btrim(p_action->>'subject')) not between 1 and 200
      then raise exception 'Unavailable'; end if;
    eid:= (p_action->>'entryId')::uuid;
    select * into entry from kw_community.entries where id=eid and state='published';
    if not found then raise exception 'Unavailable'; end if;
    insert into kw_community.missing_information(entry_id,requester,subject)
      values(eid,who,btrim(p_action->>'subject'));
    perform kw_community.enqueue_notification(entry.author,'missing_information',eid,null,
      'missing:'||eid||':'||who,btrim(p_action->>'subject'),'A renter requested missing property information.');
    return eid;
  elsif op='reminder' then
    if who is null or p_action->>'kind' not in ('post_viewing','post_move')
      then raise exception 'Unavailable'; end if;
    insert into kw_community.contribution_reminders(account,kind,enabled,next_at)
      values(who,p_action->>'kind',coalesce((p_action->>'enabled')::boolean,false),
        (p_action->>'nextAt')::timestamptz)
      on conflict(account,kind) do update set enabled=excluded.enabled,next_at=excluded.next_at;
    return gen_random_uuid();
  elsif op='mark_notification_read' then
    if who is null then raise exception 'Unavailable'; end if;
    eid:= (p_action->>'id')::uuid;
    update kw_community.notifications set read_at=clock_timestamp()
      where id=eid and account=who;
    if not found then raise exception 'Unavailable'; end if;
    return eid;
  elsif op='approve' then
    eid:=kw_community.cribwise_community_write_v17(p_action);
    select * into entry from kw_community.entries where id=eid;
    insert into kw_community.contribution_impact(account)
      values(entry.author) on conflict(account) do update set accepted_observations=
        contribution_impact.accepted_observations+1,updated_at=clock_timestamp();
    perform kw_community.enqueue_notification(entry.author,'contributor_recognition',eid,null,
      'recognized:'||eid,'Contributor recognition','An eligible observation was accepted.');
    return eid;
  elsif op='follow_location' or op='unfollow_location' then
    if who is null then raise exception 'Unavailable'; end if;
    eid:=coalesce((p_action->>'space')::uuid,gen_random_uuid());
    perform public.cribwise_community_preference(jsonb_build_object(
      'expectedUser',who,'space',p_action->>'space',
      'field',case op when 'follow_location' then 'following' else 'following' end,
      'value',op='follow_location'));
    return eid;
  elsif op='create' then
    eid:=kw_community.cribwise_community_write_v17(p_action);
    select * into entry from kw_community.entries where id=eid;
    if entry.post_id is not null then
      select e.author into author from kw_community.entries e where e.id=
        coalesce(entry.parent_id,entry.post_id);
      if author is not null and author<>who then
        perform kw_community.enqueue_notification(author,'reply',eid,null,
          'reply:'||eid,'New reply','Someone replied to your community contribution.');
      end if;
    end if;
    return eid;
  else
    eid:=kw_community.cribwise_community_write_v17(p_action);
  end if;
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
