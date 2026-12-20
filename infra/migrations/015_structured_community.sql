begin;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v14;
alter function public.cribwise_community_read_v14(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v14;
alter function public.cribwise_community_write_v14(jsonb) set schema kw_community;

create table kw_community.structured_observations (
  entry_id uuid primary key references kw_community.entries on delete cascade,
  payload jsonb not null,
  status text not null default 'private'
    check(status in ('private','pending','eligible','rejected','withdrawn')),
  updated_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(payload)='object'),
  check(payload->>'category' in (
    'Property viewing','Current resident experience','Former resident experience',
    'Household expense report','Neighbourhood experience','Transport experience',
    'Property information correction')),
  check(payload ? 'category')
);
revoke all on kw_community.structured_observations from public,anon,authenticated;
alter table kw_community.structured_observations enable row level security;

create view kw_community.eligible_structured as
select s.entry_id,s.payload,e.author,e.group_id,e.state,x.property_id,x.canonical_id,
  x.offer_id,x.level,x.audience,t.scope_id,t.visibility
from kw_community.structured_observations s
join kw_community.entries e on e.id=s.entry_id
left join kw_community.visible_links x on x.entry_id=e.id
left join kw_community.targets t on t.id=x.property_id
where s.status='eligible' and e.state='published';

revoke all on kw_community.eligible_structured from public,anon,authenticated;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  tab text := p_query->>'tab';
  who uuid := kw_community.viewer();
  gid uuid := (p_query->>'groupId')::uuid;
  target uuid;
  result jsonb;
begin
  if tab='Passport' then
    result:=kw_community.cribwise_community_read_v14(p_query);
    select jsonb_agg(j.item||coalesce(jsonb_build_object('payload',s.payload),'{}') order by j.pos)
      into result
      from jsonb_array_elements(result) with ordinality j(item,pos)
      left join kw_community.structured_observations s on s.entry_id=(j.item->>'id')::uuid and s.status='eligible';
    return coalesce(result,'[]');
  end if;
  result:=kw_community.cribwise_community_read_v14(p_query);
  if jsonb_typeof(result->'items')='array' then
    select jsonb_set(result,'{items}',coalesce(jsonb_agg(
      j.item||case when s.entry_id is null then '{}'::jsonb
        else jsonb_build_object('structured',s.payload) end order by j.pos),'[]'))
    into result
    from jsonb_array_elements(result->'items') with ordinality j(item,pos)
      left join kw_community.structured_observations s on s.entry_id=(j.item->>'id')::uuid
        and (s.status='eligible' or (j.item->>'mine')::boolean);
  end if;
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  op text := p_action->>'op';
  who uuid := kw_community.viewer();
  structured jsonb := p_action->'structured';
  eid uuid;
  entry kw_community.entries;
  source_id uuid;
  evidence_id uuid;
  observation_id uuid;
  scope_id uuid;
  target_id uuid;
  tag_audience text;
  observed_at timestamptz;
begin
  if op='approve' then
    select * into entry from kw_community.entries where id=(p_action->>'id')::uuid for update;
    if not found or who is null or entry.revision is distinct from (p_action->>'revision')::int
      or entry.group_id is distinct from (p_action->>'groupId')::uuid
      or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    select t.id,t.scope_id into target_id,scope_id
      from kw_community.property_links p join kw_community.targets t on t.id=p.property_id
      where p.entry_id=entry.id and p.audience='public';
    if not found then raise exception 'Unavailable'; end if;
    update kw_community.structured_observations
      set status='eligible',updated_at=clock_timestamp() where entry_id=entry.id and status='pending';
    if not found then raise exception 'Unavailable'; end if;
    select s.payload into structured from kw_community.structured_observations s where s.entry_id=entry.id;
    insert into public.cribwise_evidence_sources(scope_id,visibility,source_type,source_reference,origin)
      values(scope_id,'public','community','kw-community:'||entry.id,'community_public')
      returning id into source_id;
    observed_at := (structured#>>'{observationPeriod,from}')::timestamptz;
    insert into public.cribwise_evidence_records(
      scope_id,property_id,source_id,claim_key,original,normalised,
      observed_at,observation_status,retrieved_at,target_match,verification,processing_version)
      values(scope_id,target_id,source_id,
        'community:'||(structured->>'category'),
        structured,
        jsonb_build_object('status','known','value',structured),
        observed_at,case when observed_at is null then 'unknown' else 'known' end,
        clock_timestamp(),'confirmed','unverified','kw804.1')
      returning id into evidence_id;
    insert into public.cribwise_property_observations(
      scope_id,property_id,attribute_key,observed_at,evidence_id,evidence_revision)
      values(scope_id,target_id,lower(replace(structured->>'category',' ','_')),
        observed_at,evidence_id,1)
      returning id into observation_id;
    perform cribwise_jobs.enqueue('process_community_observation',scope_id,target_id,
      entry.id,'kw804.1',observation_id,50,now(),4,10);
    return entry.id;
  elsif op='structure' then
    select * into entry from kw_community.entries where id=(p_action->>'id')::uuid for update;
    if not found or who is null or entry.author<>who or entry.post_id is not null
      or entry.state not in ('draft','published') or entry.group_id is distinct from (p_action->>'groupId')::uuid
      or who is distinct from (p_action->>'expectedUser')::uuid
      or entry.revision is distinct from (p_action->>'revision')::int
      or structured is null
      then raise exception 'Unavailable'; end if;
    eid:=entry.id;
    insert into kw_community.history values(eid,entry.revision,entry.body,entry.state,entry.updated_at);
    update kw_community.entries set revision=revision+1,updated_at=clock_timestamp() where id=eid;
    insert into kw_community.structured_observations(entry_id,payload,status)
      values(eid,structured,'private')
      on conflict(entry_id) do update set payload=excluded.payload,status='private',updated_at=clock_timestamp();
    return eid;
  else
    if structured is not null and op<>'create' then raise exception 'Invalid structured contribution'; end if;
    eid:=kw_community.cribwise_community_write_v14(p_action-'structured');
    if op='hide' then
      update kw_community.structured_observations set status='withdrawn',updated_at=clock_timestamp() where entry_id=eid;
    elsif op='restore' then
      update kw_community.structured_observations set status='pending',updated_at=clock_timestamp()
        where entry_id=eid and exists(select from kw_community.property_links p where p.entry_id=eid and p.audience='public');
    end if;
    if op='delete' then
      delete from kw_community.property_links where entry_id=eid;
      delete from kw_community.structured_observations where entry_id=eid;
    end if;
    if op='publish' then
      if exists(select from kw_community.property_links where entry_id=eid)
        and not exists(select from kw_community.visible_links where entry_id=eid)
        then raise exception 'Reconfirm property'; end if;
      update kw_community.structured_observations s set status='pending'
        where s.entry_id=eid and exists(select from kw_community.property_links p
          where p.entry_id=eid and p.audience='public');
    end if;
    if structured is not null then
      if not exists(select from kw_community.property_links where entry_id=eid)
        then raise exception 'Structured contribution requires a confirmed property'; end if;
      select e.state,p.audience into entry.state, tag_audience
        from kw_community.entries e
        join kw_community.property_links p on p.entry_id=e.id
        where e.id=eid;
      insert into kw_community.structured_observations(entry_id,payload,status)
        values(eid,structured,case when tag_audience='public' and entry.state='published' then 'pending' else 'private' end);
    end if;
  end if;
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb), public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
