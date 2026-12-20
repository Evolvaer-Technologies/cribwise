begin;
-- One explicit tag per root discussion. The level is checked on writes and reads.
create table kw_community.property_links (
  entry_id uuid primary key references kw_community.entries on delete cascade,
  property_id uuid references public.cribwise_properties on delete cascade,
  offer_id uuid references public.cribwise_rental_offers on delete cascade,
  level text not null check(level in ('building','dwelling','room')),
  audience text not null check(audience in ('private','public','group')),
  unresolved text check(length(btrim(unresolved)) between 1 and 160),
  updated_at timestamptz not null default clock_timestamp(),
  check ((property_id is null) = (unresolved is not null)),
  check (property_id is not null or (offer_id is null and audience='private'))
);
create index discussion_target on kw_community.property_links(property_id,offer_id);
alter table kw_community.property_links enable row level security;
revoke all on kw_community.property_links from public,anon,authenticated;

-- Same active, same-scope alias resolution as the Passport. No parent traversal.
create view kw_community.targets as
select p.id,p.scope_id,coalesce(c.id,p.id) canonical_id,p.level,s.visibility,s.group_id
from public.cribwise_properties p
join public.cribwise_property_scopes s on s.id=p.scope_id
left join private.cribwise_property_aliases a on a.alias_id=p.id and a.scope_id=p.scope_id
left join public.cribwise_properties c on c.id=a.canonical_id and c.scope_id=p.scope_id
  and c.level=p.level and c.retired_at is null
where p.retired_at is null and exists(select from public.cribwise_property_features where enabled)
  and (s.visibility='public' or (s.visibility='private' and s.owner_id=kw_community.viewer())
    or (s.visibility='group_shared' and kw_community.member_of(kw_community.viewer(),s.group_id)));

create view kw_community.target_offers as
select o.id,o.property_id,l.id listing_id,l.name,l.listing_url
from public.cribwise_rental_offers o
join kw_community.targets t on t.id=o.property_id
left join public.cribwise_listings l on l.id=o.listing_id and l.published
  and l.id not in ('10100000-0000-4000-8000-000000000001','10100000-0000-4000-8000-000000000002','10100000-0000-4000-8000-000000000003')
where (o.valid_until is null or o.valid_until>now())
  and (t.visibility<>'public' or (o.source='advertised' and l.id is not null));

create view kw_community.visible_links as
select x.entry_id,x.property_id,t.canonical_id,x.level,x.offer_id,x.audience,x.unresolved
from kw_community.property_links x join kw_community.entries e on e.id=x.entry_id
left join kw_community.targets t on t.id=x.property_id and t.level=x.level
where (x.property_id is null or t.id is not null)
  and (x.offer_id is null or exists(select from kw_community.target_offers o where o.property_id=t.id and o.id=x.offer_id))
  and kw_community.member_of(kw_community.viewer(),e.group_id)
  and (kw_community.visible(e,kw_community.viewer()) or (e.state='draft' and e.author=kw_community.viewer()))
  and ((x.audience='private' and e.author=kw_community.viewer())
    or (x.audience='public' and t.visibility='public' and e.group_id is null)
    or (x.audience='group' and e.group_id is not null and (t.visibility='public' or t.group_id=e.group_id)));
revoke all on kw_community.targets,kw_community.target_offers,kw_community.visible_links from public,anon,authenticated;

-- Keep the KW-802 operations behind a single new boundary. No alternate write path.
alter function public.cribwise_community_read(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) set schema kw_community;
revoke all on function kw_community.cribwise_community_read(jsonb),kw_community.cribwise_community_write(jsonb)
  from public,anon,authenticated;

create function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  tab text := p_query->>'tab';
  who uuid := kw_community.viewer();
  gid uuid := (p_query->>'groupId')::uuid;
  result jsonb;
  target uuid;
begin
  if tab='Targets' then
    if who is null or not kw_community.member_of(who,gid) then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]') from (
      select t.id,t.scope_id,t.canonical_id,t.level,t.visibility,
        (select coalesce(jsonb_agg(to_jsonb(o)-'property_id' order by o.id),'[]')
         from kw_community.target_offers o where o.property_id=t.id) offers
      from kw_community.targets t
      where (t.visibility<>'group_shared' or t.group_id=gid)
        and (p_query->>'after' is null or t.id>(p_query->>'after')::uuid)
      order by t.id limit 100
    ) r);
  elsif tab='Passport' then
    select canonical_id into target from kw_community.targets where id=(p_query->>'id')::uuid;
    if target is null or not kw_community.member_of(who,gid) then return '[]'; end if;
    return (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id desc),'[]') from (
      select e.id,e.body,e.created_at,x.level,x.offer_id,x.audience
      from kw_community.visible_links x join kw_community.entries e on e.id=x.entry_id
      where x.canonical_id=target and e.state='published' and e.group_id is not distinct from gid
        and (p_query->>'offerId' is null or x.offer_id=(p_query->>'offerId')::uuid)
      order by e.created_at desc,e.id desc limit 20
    ) r);
  end if;
  result:=kw_community.cribwise_community_read(p_query);
  if jsonb_typeof(result->'items')='array' then
    select jsonb_set(result,'{items}',coalesce(jsonb_agg(
      case when t.entry_id is null then j.item else j.item||jsonb_build_object('propertyTag',
        jsonb_build_object('propertyId',t.canonical_id,'level',t.level,'offerId',t.offer_id,
          'audience',t.audience,'unresolved',t.unresolved)) end order by j.pos),'[]'))
    into result from jsonb_array_elements(result->'items') with ordinality j(item,pos)
      left join kw_community.visible_links t on t.entry_id=(j.item->>'id')::uuid;
  end if;
  return result;
end $$;

create function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  op text := p_action->>'op';
  who uuid := kw_community.viewer();
  tag jsonb := p_action->'propertyTag';
  eid uuid;
  entry kw_community.entries;
  target kw_community.targets;
  audience text := tag->>'audience';
  offer uuid := (tag->>'offerId')::uuid;
begin
  if op='retag' then
    select * into entry from kw_community.entries where id=(p_action->>'id')::uuid for update;
    if not found or who is null or entry.author<>who or entry.post_id is not null
      or entry.state not in ('draft','published') or entry.group_id is distinct from (p_action->>'groupId')::uuid
      or not kw_community.member_of(who,entry.group_id)
      or who is distinct from (p_action->>'expectedUser')::uuid
      or entry.revision is distinct from (p_action->>'revision')::int or tag is null
      then raise exception 'Unavailable'; end if;
    eid:=entry.id;
    insert into kw_community.history values(eid,entry.revision,entry.body,entry.state,entry.updated_at);
    update kw_community.entries set revision=revision+1,updated_at=clock_timestamp() where id=eid;
    delete from kw_community.property_links where entry_id=eid;
    if tag='null'::jsonb then return eid; end if;
  else
    if tag is not null and op<>'create' then raise exception 'Invalid tag'; end if;
    eid:=kw_community.cribwise_community_write(p_action-'propertyTag');
    if op='delete' then delete from kw_community.property_links where entry_id=eid; end if;
    if op='publish' and exists(select from kw_community.property_links where entry_id=eid)
      and not exists(select from kw_community.visible_links where entry_id=eid)
      then raise exception 'Reconfirm property'; end if;
    if tag is null then return eid; end if;
    select * into entry from kw_community.entries where id=eid;
  end if;
  if entry.post_id is not null or tag->'confirmed' is distinct from 'true'::jsonb
    or tag-array['propertyId','canonicalId','level','offerId','audience','confirmed','unresolved'] <> '{}'::jsonb
    then raise exception 'Invalid tag'; end if;
  if tag->>'unresolved' is not null then
    if audience is distinct from 'private' or offer is not null or tag ?| array['propertyId','canonicalId']
      then raise exception 'Invalid tag'; end if;
    insert into kw_community.property_links(entry_id,level,audience,unresolved)
      values(eid,tag->>'level',audience,tag->>'unresolved');
  else
    select * into target from kw_community.targets where id=(tag->>'propertyId')::uuid;
    if not found or target.canonical_id is distinct from (tag->>'canonicalId')::uuid
      or target.level is distinct from (tag->>'level')
      or (target.visibility='group_shared' and target.group_id is distinct from entry.group_id)
      or (audience='public' and (target.visibility<>'public' or entry.group_id is not null))
      or (audience='group' and (entry.group_id is null or target.visibility='private'))
      or (offer is not null and not exists(select from kw_community.target_offers where id=offer and property_id=target.id))
      then raise exception 'Unavailable'; end if;
    insert into kw_community.property_links(entry_id,property_id,level,offer_id,audience)
      values(eid,target.id,target.level,offer,audience);
  end if;
  return eid;
end $$;
revoke all on function public.cribwise_community_read(jsonb), public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
