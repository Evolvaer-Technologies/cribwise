begin;
create schema kw_community;
revoke all on schema kw_community from public, anon, authenticated;

create table kw_community.members (
  account uuid primary key references auth.users on delete cascade,
  handle text unique not null default left(replace(gen_random_uuid()::text,'-',''),12),
  moderator boolean not null default false
);
create table kw_community.entries (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references kw_community.members on delete cascade,
  anonymous boolean not null,
  group_id uuid references public.cribwise_groups on delete cascade,
  -- A root post has neither pointer. A comment points to its post.
  -- A reply also points to the top-level comment it answers.
  post_id uuid references kw_community.entries on delete cascade,
  parent_id uuid references kw_community.entries on delete cascade,
  category text not null check(category in ('General','Deposits','Guarantors','51 vs 44 weeks','Bills included','Commute times','Moving dates')),
  body text not null,
  state text not null check(state in ('draft','published','hidden','removed','deleted')),
  revision int not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check(parent_id is null or post_id is not null),
  check(length(body)<=case when post_id is null then 600 else 1200 end),
  check(state='deleted' or body ~ '[^[:space:]]' or (body='' and post_id is null))
);
create index community_feed on kw_community.entries(group_id,created_at desc,id desc) where post_id is null and state='published';
create index community_thread on kw_community.entries(post_id,created_at desc,id desc);
create index community_owner on kw_community.entries(author,created_at desc);
create index community_parent on kw_community.entries(parent_id);
create table kw_community.photos (
  entry_id uuid primary key references kw_community.entries on delete cascade,
  images jsonb not null
);
create table kw_community.history (
  entry_id uuid references kw_community.entries on delete cascade,
  revision int not null,
  body text not null,
  state text not null,
  changed_at timestamptz not null,
  primary key(entry_id,revision)
);
create table kw_community.moderation (
  entry_id uuid references kw_community.entries on delete cascade,
  revision int not null,
  actor uuid references auth.users on delete set null,
  action text not null check(action in ('hide','restore','remove')),
  created_at timestamptz not null default clock_timestamp(),
  primary key(entry_id,revision)
);
create table kw_community.marks (
  entry_id uuid references kw_community.entries on delete cascade,
  account uuid references auth.users on delete cascade,
  kind text check(kind in ('like','bookmark')),
  created_at timestamptz not null default clock_timestamp(),
  primary key(entry_id,kind,account)
);
create index community_saved on kw_community.marks(account,kind,entry_id);

-- Clients never receive base table privileges, including author IDs and old revisions.
revoke all on all tables in schema kw_community from public,anon,authenticated;
alter table kw_community.members enable row level security;
alter table kw_community.entries enable row level security;
alter table kw_community.photos enable row level security;
alter table kw_community.history enable row level security;
alter table kw_community.moderation enable row level security;
alter table kw_community.marks enable row level security;
create policy self on kw_community.members for select to authenticated using(account=(select auth.uid()));
create policy self on kw_community.marks for select to authenticated using(account=(select auth.uid()));
create policy own on kw_community.entries for select to authenticated
  using(author=(select auth.uid()) and state in ('published','draft') and
    (group_id is null or group_id in (select private.cribwise_member_group_ids())));
-- No client policies for photos, moderation, historical text or direct writes.

create function kw_community.viewer() returns uuid language sql stable set search_path='' as $$
  select case when coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous','false')='false'
    then auth.uid() end
$$;
create function kw_community.member_of(who uuid, gid uuid) returns boolean
language sql stable set search_path='' as $$
  select gid is null or exists(select from public.cribwise_group_members where group_id=gid and user_id=who)
$$;
create function kw_community.visible(e kw_community.entries, who uuid) returns boolean
language sql stable set search_path='' as $$
  select e.state='published' and kw_community.member_of(who,e.group_id)
    and (e.post_id is null or exists(select from kw_community.entries p where p.id=e.post_id and p.state='published'))
    and (e.parent_id is null or exists(select from kw_community.entries p where p.id=e.parent_id and p.state='published'))
$$;
revoke all on all functions in schema kw_community from public,anon,authenticated;

create function public.cribwise_community_read(p_query jsonb) returns jsonb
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
begin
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
    where e.group_id is not distinct from gid and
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
      'id',p.id,'postId',p.post_id,'parentId',p.parent_id,'category',p.category,'body',p.body,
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

create function public.cribwise_community_write(p_action jsonb) returns uuid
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
begin
  if who is null or op is null or
     (p_action ? 'expectedUser' and (p_action->>'expectedUser')::uuid is distinct from who)
     or p_action ?| array['author','user_id','account','state','moderator'] then
    raise exception 'Unavailable'; end if;
  if op='create' then
    if new_body is null or (images is null and new_body !~ '[^[:space:]]')
      then raise exception 'A message or photo is required'; end if;
    if not kw_community.member_of(who,gid) then raise exception 'Unavailable'; end if;
    if root is not null then
      select * into old from kw_community.entries where id=root and post_id is null
        and group_id is not distinct from gid and state='published' for share;
      if not found then raise exception 'Unavailable'; end if;
      category:=old.category;
      if parent is not null then
        perform from kw_community.entries where id=parent and post_id=root and parent_id is null
          and state='published' for share;
        if not found then raise exception 'Unavailable'; end if;
      end if;
    elsif parent is not null then raise exception 'Unavailable'; end if;
    insert into kw_community.members(account) values(who) on conflict do nothing;
    insert into kw_community.entries(author,anonymous,group_id,post_id,parent_id,category,body,state)
      values(who,coalesce((p_action->>'anonymous')::boolean,true),gid,root,parent,category,new_body,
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
