begin;

-- Curated discovery hierarchy. Never copy addresses, coordinates or profile metadata here.
create table kw_community.spaces (
  slug text primary key check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=80 and slug not in ('following','discover')),
  name text not null check(length(btrim(name)) between 1 and 90),
  kind text not null check(kind in ('country','region','city','town','neighbourhood','district','topic')),
  parent text references kw_community.spaces(slug),
  check ((kind in ('country','topic')) = (parent is null)),
  check (kind<>'district' or name ~ '^([A-Z]{1,2}[0-9][0-9A-Z]?|GIR)$'),
  check (kind<>'topic' or name in ('Deposits','Guarantors','51 vs 44 weeks','Bills included','Commute times','Moving dates'))
);
-- Cities and towns both identify a canonical locality. Same names under distinct
-- parents are valid. A UK outward code identifies one district across regions.
create unique index community_location_identity on kw_community.spaces (
  (case when kind='district' then '' else coalesce(parent,'') end),
  (case when kind in ('city','town') then 'locality' else kind end),
  lower(btrim(regexp_replace(normalize(name,NFKC),'[[:space:]]+',' ','g')))
);
create function kw_community.check_space() returns trigger language plpgsql set search_path='' as $$
declare parent_kind text;
begin
  if tg_op='UPDATE' and (old.slug,old.parent,old.kind) is distinct from (new.slug,new.parent,new.kind)
    then raise exception 'Location identity is immutable'; end if;
  if new.parent is null then return new; end if;
  select kind into parent_kind from kw_community.spaces where slug=new.parent;
  if parent_kind is null or not (case new.kind
    when 'region' then parent_kind='country'
    when 'city' then parent_kind in ('country','region')
    when 'town' then parent_kind in ('country','region')
    when 'neighbourhood' then parent_kind in ('city','town')
    when 'district' then parent_kind in ('country','region','city','town')
    else false end) then raise exception 'Invalid community hierarchy'; end if;
  return new;
end $$;
revoke all on function kw_community.check_space() from public,anon,authenticated;
create trigger validate_community_space before insert or update on kw_community.spaces
  for each row execute function kw_community.check_space();

insert into kw_community.spaces values
  ('england','England','country',null),('scotland','Scotland','country',null),
  ('wales','Wales','country',null),('northern-ireland','Northern Ireland','country',null),
  ('deposits','Deposits','topic',null),('guarantors','Guarantors','topic',null),
  ('contract-length','51 vs 44 weeks','topic',null),('bills-included','Bills included','topic',null),
  ('commute-times','Commute times','topic',null),('moving-dates','Moving dates','topic',null);
insert into kw_community.spaces values
  ('greater-manchester','Greater Manchester','region','england'),
  ('west-yorkshire','West Yorkshire','region','england');
insert into kw_community.spaces values
  ('manchester','Manchester','city','greater-manchester'),
  ('salford','Salford','city','greater-manchester'),
  ('bolton','Bolton','town','greater-manchester'),
  ('leeds','Leeds','city','west-yorkshire'),
  ('m14','M14','district','greater-manchester'),('ls6','LS6','district','west-yorkshire');
insert into kw_community.spaces values
  ('hulme','Hulme','neighbourhood','manchester'),('rusholme','Rusholme','neighbourhood','manchester'),
  ('fallowfield','Fallowfield','neighbourhood','manchester'),('withington','Withington','neighbourhood','manchester'),
  ('moss-side','Moss Side','neighbourhood','manchester'),('salford-quays','Salford Quays','neighbourhood','salford'),
  ('headingley','Headingley','neighbourhood','leeds');

create table kw_community.subscriptions (
  account uuid references auth.users on delete cascade,
  space text references kw_community.spaces,
  joined boolean not null default false,
  following boolean not null default false,
  notifications text not null default 'off' check(notifications in ('off','digest','all')),
  primary key(account,space),
  check(joined or following)
);
alter table kw_community.entries add column space text references kw_community.spaces,
  add check(space is null or group_id is null);
create index community_space_posts on kw_community.entries(space,created_at desc,id desc)
  where state='published' and post_id is null;
revoke all on kw_community.spaces,kw_community.subscriptions from public,anon,authenticated;
alter table kw_community.spaces enable row level security;
alter table kw_community.subscriptions enable row level security;
create policy directory on kw_community.spaces for select to anon,authenticated using(true);
create policy own_interests on kw_community.subscriptions for select to authenticated
  using(account=(select auth.uid()));

-- Serialize a user's preference changes. Only the requested field changes.
create function public.cribwise_community_preference(p_change jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  who uuid := kw_community.viewer();
  target text := p_change->>'space';
  pref kw_community.subscriptions;
  field text := p_change->>'field';
begin
  if who is null or (p_change->>'expectedUser')::uuid is distinct from who or
     p_change - array['space','field','value','expectedUser'] <> '{}'::jsonb or
     not exists(select from kw_community.spaces where slug=target)
     then raise exception 'Unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text || target,802));
  select * into pref from kw_community.subscriptions where account=who and space=target;
  if not found then pref := row(who,target,false,false,'off'); end if;
  if field in ('joined','following') and jsonb_typeof(p_change->'value')='boolean' then
    if field='joined' then pref.joined:=(p_change->>'value')::boolean;
    else pref.following:=(p_change->>'value')::boolean; end if;
  elsif field='notifications' and (pref.joined or pref.following) and p_change->>'value' in ('off','digest','all')
    then pref.notifications:=p_change->>'value';
  else raise exception 'Invalid preference'; end if;
  if pref.joined or pref.following then
    insert into kw_community.subscriptions select pref.*
      on conflict(account,space) do update set joined=excluded.joined,following=excluded.following,notifications=excluded.notifications;
  else
    delete from kw_community.subscriptions where account=who and space=target;
    pref.notifications:='off';
  end if;
  return jsonb_build_object('joined',pref.joined,'following',pref.following,'notifications',pref.notifications);
end $$;
revoke all on function public.cribwise_community_preference(jsonb) from public,anon,authenticated;
grant execute on function public.cribwise_community_preference(jsonb) to authenticated;

-- Keep the KW-801 visibility gates before applying the additional feed scope.
create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  who uuid := kw_community.viewer();
  moderator boolean := exists(select from kw_community.members where account=who and moderator);
  tab text := coalesce(p_query->>'tab','Latest');
  gid uuid := (p_query->>'groupId')::uuid;
  target uuid := (p_query->>'id')::uuid;
  n int := coalesce((p_query->>'limit')::int,20);
  cursor_at timestamptz := (p_query#>>'{cursor,at}')::timestamptz;
  cursor_id uuid := (p_query#>>'{cursor,id}')::uuid;
  score bigint := (p_query#>>'{cursor,score}')::bigint;
  result jsonb;
  selected text := p_query->>'space';
  followed boolean := coalesce((p_query->>'following')::boolean,false);
  space_ids text[];
  topic_names text[];
begin
  if tab='Directory' then
    return (select jsonb_agg(jsonb_build_object('slug',s.slug,'name',s.name,'kind',s.kind,'parent',s.parent,
        'joined',coalesce(u.joined,false),'following',coalesce(u.following,false),
        'notifications',coalesce(u.notifications,'off')) order by s.name,s.slug)
      from kw_community.spaces s left join kw_community.subscriptions u on u.space=s.slug and u.account=who);
  end if;
  if selected is not null or followed then
    if gid is not null or tab in ('Thread','History','Photos','Moderation')
      or (followed and (who is null or selected is not null))
      or (selected is not null and not exists(select from kw_community.spaces where slug=selected))
      then raise exception 'Unavailable'; end if;
    with recursive scope as (
      select s.slug,s.kind,s.name from kw_community.spaces s
        where s.slug=selected or (followed and exists(select from kw_community.subscriptions u
          where u.account=who and u.space=s.slug and u.following))
      union
      select s.slug,s.kind,s.name from kw_community.spaces s join scope parent on s.parent=parent.slug
        where coalesce((p_query->>'descendants')::boolean,true)
    ) select coalesce(array_agg(slug),'{}'),coalesce(array_agg(name) filter(where kind='topic'),'{}')
      into space_ids,topic_names from scope;
  end if;
  if n not between 1 and 40 or length(p_query->>'search')>100 or
     tab not in ('Latest','Popular','Unanswered','My posts','Saved','Moderation','Thread','History','Photos')
     then raise exception 'Invalid query'; end if;
  if not kw_community.member_of(who,gid) or (tab in ('Saved','My posts','History') and who is null)
     or (tab='Moderation' and (not moderator or gid is not null)) then raise exception 'Unavailable'; end if;
  if tab='Photos' then
    return (select ph.images from kw_community.photos ph join kw_community.entries e on e.id=ph.entry_id
      where e.id=target and e.group_id is not distinct from gid and
      (kw_community.visible(e,who) or (e.author=who and e.state='draft') or
       (moderator and gid is null and e.state='hidden')));
  end if;
  if tab='History' then
    return (select coalesce(jsonb_agg(to_jsonb(r) order by revision desc),'[]') from (
      select h.revision,h.changed_at,h.state,h.body from kw_community.history h join kw_community.entries e on e.id=h.entry_id
      where e.id=target and e.author=who and e.group_id is not distinct from gid and e.state in ('draft','published')
        and (e.state='draft' or kw_community.visible(e,who)) and (score is null or h.revision<score)
      order by h.revision desc limit n) r);
  end if;
  -- A null group is always public scope, even for members of private groups.
  with candidates as (
    select e.*,m.handle,
      (select count(*) from kw_community.marks k where k.entry_id=e.id and k.kind='like') likes,
      (select count(*) from kw_community.entries c where c.post_id=e.id and kw_community.visible(c,who)) replies
    from kw_community.entries e join kw_community.members m on m.account=e.author
    where e.group_id is not distinct from gid
      and (space_ids is null or e.space=any(space_ids) or e.category=any(topic_names)) and
      case
        when tab='Moderation' then e.state='hidden'
        when tab='My posts' then e.author=who and (e.state='draft' or kw_community.visible(e,who))
        when tab='Thread' then e.post_id=target and kw_community.visible(e,who)
        when tab='Saved' then kw_community.visible(e,who) and exists(
          select from kw_community.marks b where b.entry_id=e.id and b.account=who and b.kind='bookmark')
        else e.post_id is null and kw_community.visible(e,who) end
      and (p_query->>'category' is null or e.category=p_query->>'category')
      and strpos(lower(e.body),lower(coalesce(p_query->>'search','')))>0
  ), ranked as (
    select c.*,case when tab='Popular' then likes else 0 end rank_score
    from candidates c where tab<>'Unanswered' or replies=0
  ), page as (
    select * from ranked where cursor_at is null or (rank_score,created_at,id)<(score,cursor_at,cursor_id)
    order by rank_score desc,created_at desc,id desc limit n+1
  )
  select jsonb_build_object('moderator',moderator,'more',count(*)>n,
    'items',coalesce(jsonb_agg(jsonb_build_object(
      'space',p.space,'spaceName',(select s.name from kw_community.spaces s where s.slug=p.space),'id',p.id,'postId',p.post_id,'parentId',p.parent_id,'category',p.category,'body',p.body,
      'author',case when p.anonymous then 'Anonymous' else 'Renter '||p.handle end,
      'mine',coalesce(p.author=who,false),'state',p.state,'revision',p.revision,
      'createdAt',p.created_at,'updatedAt',p.updated_at,'likes',p.likes,'replies',p.replies,
      'photos',exists(select from kw_community.photos where entry_id=p.id),
      'liked',exists(select from kw_community.marks where entry_id=p.id and account=who and kind='like'),
      'saved',exists(select from kw_community.marks where entry_id=p.id and account=who and kind='bookmark')
    ) order by p.rank_score desc,p.created_at desc,p.id desc) filter(where p.pos<=n),'[]'))
    into result from (select *,row_number() over(order by rank_score desc,created_at desc,id desc) pos from page) p;
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  who uuid := kw_community.viewer();
  op text := p_action->>'op';
  target uuid := (p_action->>'id')::uuid;
  gid uuid := (p_action->>'groupId')::uuid;
  root uuid := (p_action->>'postId')::uuid;
  parent uuid := (p_action->>'parentId')::uuid;
  category text := coalesce(p_action->>'category','General');
  new_body text := btrim(p_action->>'body');
  images jsonb := p_action->'images';
  old kw_community.entries;
  next_state text;
  destination text := p_action->>'space';
  topic_name text;
begin
  if who is null or op is null or
     (p_action ? 'expectedUser' and (p_action->>'expectedUser')::uuid is distinct from who)
     or p_action ?| array['author','user_id','account','state','moderator'] then
    raise exception 'Unavailable'; end if;
  if op='create' then
    if new_body is null or (images is null and new_body !~ '[^[:space:]]')
      then raise exception 'A message or photo is required'; end if;
    if not kw_community.member_of(who,gid) then raise exception 'Unavailable'; end if;
    if destination is not null then
      if gid is not null or root is not null then raise exception 'Unavailable'; end if;
      perform from kw_community.subscriptions where account=who and space=destination and joined for share;
      if not found then raise exception 'Join this community first'; end if;
      select name into topic_name from kw_community.spaces where slug=destination and kind='topic';
      if found then category:=topic_name; end if;
    end if;
    if root is not null then
      select * into old from kw_community.entries where id=root and post_id is null
        and group_id is not distinct from gid and state='published' for share;
      if not found then raise exception 'Unavailable'; end if;
      category:=old.category;
      destination:=old.space;
      if parent is not null then
        perform from kw_community.entries where id=parent and post_id=root and parent_id is null
          and state='published' for share;
        if not found then raise exception 'Unavailable'; end if;
      end if;
    elsif parent is not null then raise exception 'Unavailable'; end if;
    insert into kw_community.members(account) values(who) on conflict do nothing;
    insert into kw_community.entries(space,author,anonymous,group_id,post_id,parent_id,category,body,state)
      values(destination,who,coalesce((p_action->>'anonymous')::boolean,true),gid,root,parent,category,new_body,
        case when (p_action->>'draft')::boolean is true then 'draft' else 'published' end)
      returning id into target;
    if images is not null then
      if root is not null or jsonb_array_length(images) not between 1 and 4 or exists(
        select from jsonb_array_elements_text(images) i where i is null or length(i)>180000
        or i !~ '^/9j/[A-Za-z0-9+/]+={0,2}$') then raise exception 'Invalid images'; end if;
      insert into kw_community.photos values(target,images);
    end if;
    return target;
  end if;
  select * into old from kw_community.entries where id=target and group_id is not distinct from gid for update;
  if not found or not kw_community.member_of(who,gid) then raise exception 'Unavailable'; end if;
  if op in ('like','bookmark') then
    if not kw_community.visible(old,who) or jsonb_typeof(p_action->'enabled') is distinct from 'boolean'
      then raise exception 'Unavailable'; end if;
    if (p_action->>'enabled')::boolean then
      insert into kw_community.marks values(target,who,op,default) on conflict do nothing;
    else delete from kw_community.marks where entry_id=target and account=who and kind=op; end if;
    return target;
  end if;
  if old.revision is distinct from (p_action->>'revision')::int then raise exception 'Unavailable'; end if;
  if op in ('hide','restore','remove') then
    if gid is not null or old.state not in ('published','hidden')
       or not exists(select from kw_community.members where account=who and moderator)
       or (op='hide' and old.state<>'published') or (op='restore' and old.state<>'hidden')
       then raise exception 'Unavailable'; end if;
    next_state:=case op when 'hide' then 'hidden' when 'restore' then 'published' else 'removed' end;
    insert into kw_community.moderation(entry_id,revision,actor,action) values(target,old.revision+1,who,op);
  else
    if old.author<>who or old.state not in ('draft','published') or op not in ('edit','publish','delete')
       or (op='publish' and old.state<>'draft') then raise exception 'Unavailable'; end if;
    if op='publish' and old.space is not null and old.post_id is null then
      perform from kw_community.subscriptions where account=who and space=old.space and joined for share;
      if not found then raise exception 'Join this community first'; end if;
    end if;
    if op='edit' and (new_body is null or new_body !~ '[^[:space:]]') then raise exception 'A message is required'; end if;
    if op<>'delete' and old.post_id is not null then
      if not exists(select from kw_community.entries where id=old.post_id and state='published')
        or (old.parent_id is not null and not exists(select from kw_community.entries where id=old.parent_id and state='published'))
        then raise exception 'Unavailable'; end if;
    end if;
    next_state:=case op when 'delete' then 'deleted' when 'publish' then 'published' else old.state end;
  end if;
  if op='delete' then
    delete from kw_community.photos where entry_id=target;
    delete from kw_community.history where entry_id=target;
    delete from kw_community.marks where entry_id=target;
  else
    insert into kw_community.history values(target,old.revision,old.body,old.state,old.updated_at);
  end if;
  update kw_community.entries set state=next_state, revision=revision+1,updated_at=clock_timestamp(),
    body=case op when 'delete' then '' when 'edit' then new_body else old.body end where id=target;
  return target;
end $$;
revoke all on function public.cribwise_community_read(jsonb), public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
