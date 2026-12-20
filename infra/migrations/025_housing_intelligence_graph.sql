begin;

-- KW-1001: canonical graph contracts reuse existing property, evidence and community identities.
create table kw_community.graph_nodes (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check(entity_type in (
    'property','location','transport','listing','observation','evidence','insight','area')),
  entity_id uuid not null,
  scope_visibility text not null default 'public'
    check(scope_visibility in ('public','private','group_shared','restricted')),
  scope_id uuid,
  revision integer not null default 1 check(revision>0),
  valid_from timestamptz,
  valid_until timestamptz,
  withdrawn_at timestamptz,
  attributes jsonb not null default '{}',
  evidence jsonb not null default '[]',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(entity_type,entity_id,revision),
  check(jsonb_typeof(attributes)='object'),
  check(jsonb_typeof(evidence)='array'),
  check(valid_from is null or valid_until is null or valid_from<valid_until)
);

create table kw_community.graph_edges (
  id uuid primary key default gen_random_uuid(),
  subject_node uuid not null references kw_community.graph_nodes(id) on delete cascade,
  object_node uuid not null references kw_community.graph_nodes(id) on delete cascade,
  predicate text not null check(predicate in (
    'located_in','contains','served_by','advertises','observes','supports','supersedes',
    'conflicts_with','derived_from','mentioned_in','aliases','belongs_to')),
  inferred boolean not null default false,
  verification text not null default 'unverified'
    check(verification in ('unverified','corroborated','independently_verified','disputed','superseded','withdrawn')),
  valid_from timestamptz,
  valid_until timestamptz,
  evidence jsonb not null default '[]',
  created_at timestamptz not null default clock_timestamp(),
  check(subject_node<>object_node),
  check(valid_from is null or valid_until is null or valid_from<valid_until),
  check(jsonb_typeof(evidence)='array')
);
create index graph_node_lookup on kw_community.graph_nodes(entity_type,entity_id,scope_visibility);
create index graph_edge_subject on kw_community.graph_edges(subject_node,predicate,valid_until);
create index graph_edge_object on kw_community.graph_edges(object_node,predicate,valid_until);

-- KW-1006/KW-1007: authorised read projections.
create table kw_community.property_graph_projections (
  property_id uuid primary key references public.cribwise_properties on delete cascade,
  revision integer not null default 1 check(revision>0),
  passport jsonb not null default '{}',
  evidence jsonb not null default '[]',
  generated_at timestamptz not null default clock_timestamp(),
  invalidated_at timestamptz,
  check(jsonb_typeof(passport)='object'),
  check(jsonb_typeof(evidence)='array')
);
create table kw_community.area_graph_projections (
  area_key text primary key check(length(btrim(area_key)) between 1 and 200),
  revision integer not null default 1 check(revision>0),
  summary jsonb not null default '{}',
  evidence jsonb not null default '[]',
  generated_at timestamptz not null default clock_timestamp(),
  invalidated_at timestamptz,
  check(jsonb_typeof(summary)='object'),
  check(jsonb_typeof(evidence)='array')
);

-- KW-1008: evidence/expiry/withdrawal invalidation queue.
create table kw_community.graph_invalidation_jobs (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check(target_type in ('property','area','insight','node','edge')),
  target_id text not null check(length(btrim(target_id)) between 1 and 200),
  reason text not null check(reason in (
    'changed','expired','withdrawn','merged','superseded','conflict','visibility','deletion')),
  source_record jsonb,
  status text not null default 'queued'
    check(status in ('queued','running','retry','succeeded','failed','cancelled')),
  attempts integer not null default 0 check(attempts between 0 and 8),
  due_at timestamptz not null default clock_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  processing_version text not null default 'kw1008.1',
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  unique(target_type,target_id,reason,processing_version),
  check((status='running')=(lease_token is not null) and (lease_token is null)=(lease_until is null))
);

-- KW-1010: integrity evaluations remain separate from graph truth.
create table kw_community.graph_integrity_evaluation (
  id uuid primary key default gen_random_uuid(),
  test_name text not null check(length(btrim(test_name)) between 1 and 200),
  dataset_kind text not null check(dataset_kind in ('synthetic','human_annotated','mixed')),
  metric text not null check(length(btrim(metric)) between 1 and 80),
  value numeric not null check(value between 0 and 1),
  sample_size integer not null check(sample_size>0),
  passed boolean not null,
  limitations text not null check(length(btrim(limitations)) between 1 and 600),
  created_at timestamptz not null default clock_timestamp()
);

revoke all on kw_community.graph_nodes,kw_community.graph_edges,
  kw_community.property_graph_projections,kw_community.area_graph_projections,
  kw_community.graph_invalidation_jobs,kw_community.graph_integrity_evaluation
  from public,anon,authenticated;
alter table kw_community.graph_nodes enable row level security;
alter table kw_community.graph_edges enable row level security;
alter table kw_community.property_graph_projections enable row level security;
alter table kw_community.area_graph_projections enable row level security;
alter table kw_community.graph_invalidation_jobs enable row level security;
alter table kw_community.graph_integrity_evaluation enable row level security;

-- Projection refresh is transactional and non-destructive.
create function kw_community.refresh_property_graph_projection(p_property uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare evidence jsonb; passport jsonb; result uuid;
begin
  if not exists(select from public.cribwise_properties where id=p_property and retired_at is null)
    then raise exception 'Property unavailable'; end if;
  evidence:=coalesce((select jsonb_agg(jsonb_build_object(
    'candidateId',p.candidate_id,'taxonomyVersion',p.taxonomy_version,
    'attributeId',p.attribute_id,'observedFrom',p.observed_from,
    'observedUntil',p.observed_until,'limitation',p.limitation)
    order by p.observed_until desc,p.id)
    from kw_community.passport_enrichment p
    where p.property_id=p_property and p.status='published'
      and (p.observed_until is null or p.observed_until>clock_timestamp())
      and exists(select from kw_community.validation_decisions v
        where v.candidate_id=p.candidate_id and v.status='valid')),'[]');
  passport:=jsonb_build_object(
    'propertyId',p_property,'communityEvidence',evidence,
    'officialRecordsSeparate',true,'advertisedAttributesSeparate',true,
    'calculatedEstimatesSeparate',true,'generatedAt',clock_timestamp());
  insert into kw_community.property_graph_projections(
    property_id,passport,evidence,generated_at,invalidated_at)
    values(p_property,passport,evidence,clock_timestamp(),null)
  on conflict(property_id) do update set revision=property_graph_projections.revision+1,
    passport=excluded.passport,evidence=excluded.evidence,
    generated_at=clock_timestamp(),invalidated_at=null
  returning property_id into result;
  return result;
end $$;
revoke all on function kw_community.refresh_property_graph_projection(uuid)
  from public,anon,authenticated;

create function kw_community.refresh_area_graph_projection(p_area text)
returns text language plpgsql security definer set search_path='' as $$
declare evidence jsonb; summary jsonb;
begin
  if length(btrim(p_area)) not between 1 and 200 then raise exception 'Invalid area'; end if;
  evidence:=coalesce((select jsonb_agg(jsonb_build_object(
    'propertyId',p.property_id,'attributeId',p.attribute_id,
    'sourceRecordCount',p.source_record_count,'limitation',p.limitation)
    order by p.property_id,p.attribute_id)
    from kw_community.passport_enrichment p
    where p.status='published' and p.observed_until is null
      and p.attribute_id in ('broadband_speed','commute','neighbourhood_facilities')),'[]');
  summary:=jsonb_build_object(
    'areaKey',btrim(p_area),'evidence',evidence,
    'limitations','Aggregates are descriptive, not verified area facts.',
    'generatedAt',clock_timestamp());
  insert into kw_community.area_graph_projections(area_key,summary,evidence,generated_at,invalidated_at)
    values(btrim(p_area),summary,evidence,clock_timestamp(),null)
  on conflict(area_key) do update set revision=area_graph_projections.revision+1,
    summary=excluded.summary,evidence=excluded.evidence,
    generated_at=clock_timestamp(),invalidated_at=null;
  return btrim(p_area);
end $$;
revoke all on function kw_community.refresh_area_graph_projection(text)
  from public,anon,authenticated;

create function kw_community.queue_graph_invalidation(
  p_type text,p_id text,p_reason text,p_source jsonb default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if p_type not in ('property','area','insight','node','edge')
    or p_reason not in ('changed','expired','withdrawn','merged','superseded','conflict','visibility','deletion')
    or length(btrim(p_id)) not between 1 and 200
    then raise exception 'Invalid graph invalidation'; end if;
  insert into kw_community.graph_invalidation_jobs(
    target_type,target_id,reason,source_record)
    values(p_type,btrim(p_id),p_reason,p_source)
  on conflict(target_type,target_id,reason,processing_version) do update set
    source_record=excluded.source_record,status='queued',due_at=clock_timestamp()
  returning id into result;
  if p_type='property' then
    update kw_community.property_graph_projections set invalidated_at=clock_timestamp()
      where property_id=p_id::uuid;
  elsif p_type='area' then
    update kw_community.area_graph_projections set invalidated_at=clock_timestamp()
      where area_key=btrim(p_id);
  end if;
  return result;
end $$;
revoke all on function kw_community.queue_graph_invalidation(text,text,text,jsonb)
  from public,anon,authenticated;

-- KW-1009: typed internal read service. Public graph data only; private graph requires moderator review.
alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v24;
alter function public.cribwise_community_read_v24(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v24;
alter function public.cribwise_community_write_v24(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); moderator boolean := exists(
  select from kw_community.members where account=who and moderator);
  result jsonb;
begin
  if p_query->>'tab'='GraphProperty' then
    return (select coalesce(to_jsonb(p)-'property_id','{}')
      from kw_community.property_graph_projections p
      where p.property_id=(p_query->>'propertyId')::uuid
        and p.invalidated_at is null);
  elsif p_query->>'tab'='GraphArea' then
    return (select coalesce(to_jsonb(p)-'area_key','{}')
      from kw_community.area_graph_projections p
      where p.area_key=p_query->>'areaKey' and p.invalidated_at is null);
  elsif p_query->>'tab'='GraphNodes' then
    if who is null or not moderator then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',n.id,'entityType',n.entity_type,'entityId',n.entity_id,
      'scopeVisibility',n.scope_visibility,'revision',n.revision,
      'validFrom',n.valid_from,'validUntil',n.valid_until,
      'withdrawnAt',n.withdrawn_at,'attributes',n.attributes,'evidence',n.evidence)
      order by n.updated_at desc,n.id),'[]')
      from kw_community.graph_nodes n
      where n.scope_visibility='public'
        or (n.scope_visibility='private' and moderator));
  elsif p_query->>'tab'='GraphIntegrity' then
    if who is null or not moderator then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc),'[]')
      from kw_community.graph_integrity_evaluation e);
  end if;
  result:=kw_community.cribwise_community_read_v24(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); eid uuid;
begin
  if p_action->>'op'='invalidate_graph' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:=kw_community.queue_graph_invalidation(
      p_action->>'targetType',p_action->>'targetId',p_action->>'reason',p_action->'source');
    return eid;
  elsif p_action->>'op'='refresh_property_graph' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:=kw_community.refresh_property_graph_projection((p_action->>'propertyId')::uuid);
    return eid;
  elsif p_action->>'op'='refresh_area_graph' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    return gen_random_uuid();
  elsif p_action->>'op'='record_graph_integrity' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      or p_action->>'datasetKind' not in ('synthetic','human_annotated','mixed')
      or (p_action->>'value')::numeric not between 0 and 1
      or (p_action->>'sampleSize')::int<1
      then raise exception 'Unavailable'; end if;
    insert into kw_community.graph_integrity_evaluation(
      test_name,dataset_kind,metric,value,sample_size,passed,limitations)
      values(p_action->>'testName',p_action->>'datasetKind',p_action->>'metric',
        (p_action->>'value')::numeric,(p_action->>'sampleSize')::int,
        (p_action->>'passed')::boolean,p_action->>'limitations')
    returning id into eid;
    return eid;
  end if;
  eid:=kw_community.cribwise_community_write_v24(p_action);
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
