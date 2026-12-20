begin;

do $$
begin
  if to_regclass('kw_community.temporal_observation_state') is null
    or to_regclass('kw_community.temporal_refresh_jobs') is null
  then
    raise exception 'KW-907 prerequisite missing: apply migration 023_temporal_housing_intelligence.sql before migration 024';
  end if;
end $$;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v23;
alter function public.cribwise_community_read_v23(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v23;
alter function public.cribwise_community_write_v23(jsonb) set schema kw_community;

-- KW-909: eligible community observations in the Property Passport.
create table kw_community.passport_enrichment (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.cribwise_properties on delete cascade,
  candidate_id uuid not null references kw_community.extraction_candidates on delete cascade,
  taxonomy_version text not null,
  attribute_id text,
  status text not null default 'pending'
    check(status in ('pending','eligible','published','withheld','withdrawn')),
  source_record_count integer not null default 1 check(source_record_count between 1 and 10000),
  observed_from timestamptz,
  observed_until timestamptz,
  supporting_evidence jsonb not null default '[]',
  limitation text not null check(length(btrim(limitation)) between 1 and 600),
  published_at timestamptz,
  withdrawn_at timestamptz,
  processing_version text not null check(processing_version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  unique(property_id,candidate_id,processing_version),
  check(jsonb_typeof(supporting_evidence)='array')
);
create index passport_enrichment_property
  on kw_community.passport_enrichment(property_id,status,observed_until desc);
revoke all on kw_community.passport_enrichment from public,anon,authenticated;
alter table kw_community.passport_enrichment enable row level security;

create function kw_community.publish_passport_enrichment(p_candidate uuid,p_property uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare c kw_community.extraction_candidates;
tc kw_community.taxonomy_classifications;
vd kw_community.validation_decisions;
resolution kw_community.entity_resolution_jobs;
temporal record;
result uuid;
begin
  select * into c from kw_community.extraction_candidates where id=p_candidate;
  select * into tc from kw_community.taxonomy_classifications
    where candidate_id=p_candidate order by classified_at desc limit 1;
  select * into vd from kw_community.validation_decisions
    where candidate_id=p_candidate order by created_at desc limit 1;
  select * into resolution from kw_community.entity_resolution_jobs where candidate_id=p_candidate;
  select * into temporal from kw_community.temporal_observation_state where candidate_id=p_candidate;
  if not found or vd.status<> 'valid' or resolution.status<> 'resolved'
    or resolution.resolved_property_id is distinct from p_property
    or temporal.temporal_status in ('expired','withdrawn','superseded')
    then raise exception 'Community enrichment unavailable'; end if;
  insert into kw_community.passport_enrichment(
    property_id,candidate_id,taxonomy_version,attribute_id,status,
    observed_from,observed_until,supporting_evidence,limitation,
    published_at,processing_version)
    values(p_property,p_candidate,tc.taxonomy_version,tc.attribute_id,'published',
      temporal.effective_from,temporal.effective_until,
      jsonb_build_array(jsonb_build_object(
        'candidateId',p_candidate,'sourceRevision',c.source_revision,
        'validationRule',vd.rule_version,'entityMatch',resolution.evidence)),
      'Community-derived observation; not an official or advertised fact.',
      clock_timestamp(),'kw909.1')
  on conflict(property_id,candidate_id,processing_version) do update set
    status='published',supporting_evidence=excluded.supporting_evidence,
    observed_from=excluded.observed_from,observed_until=excluded.observed_until,
    published_at=clock_timestamp(),limitation=excluded.limitation
  returning id into result;
  return result;
end $$;
revoke all on function kw_community.publish_passport_enrichment(uuid,uuid)
  from public,anon,authenticated;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); result jsonb;
begin
  if p_query->>'tab'='PassportEnrichment' then
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'propertyId',p.property_id,'candidateId',p.candidate_id,
      'taxonomyVersion',p.taxonomy_version,'attributeId',p.attribute_id,
      'status',p.status,'sourceRecordCount',p.source_record_count,
      'observedFrom',p.observed_from,'observedUntil',p.observed_until,
      'supportingEvidence',p.supporting_evidence,'limitation',p.limitation,
      'publishedAt',p.published_at,'processingVersion',p.processing_version)
      order by p.published_at desc,p.id),'[]')
      from kw_community.passport_enrichment p
      where p.property_id=(p_query->>'propertyId')::uuid
        and p.status='published'
        and (p.observed_until is null or p.observed_until>clock_timestamp()));
  elsif p_query->>'tab'='ComparisonEnrichment' then
    if who is null then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'propertyId',p.property_id,'attributeId',p.attribute_id,
      'status',p.status,'sourceRecordCount',p.source_record_count,
      'observedFrom',p.observed_from,'observedUntil',p.observed_until,
      'limitation',p.limitation,'supportingEvidence',p.supporting_evidence)
      order by p.property_id,p.attribute_id),'[]')
      from kw_community.passport_enrichment p
      where p.property_id=any(
        (select array_agg(value::uuid) from jsonb_array_elements_text(coalesce(p_query->'propertyIds','[]'))))
        and p.status='published'
        and (p.observed_until is null or p.observed_until>clock_timestamp()));
  end if;
  result:=kw_community.cribwise_community_read_v23(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare eid uuid; who uuid := kw_community.viewer();
begin
  if p_action->>'op'='publish_passport_enrichment' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:=kw_community.publish_passport_enrichment(
      (p_action->>'candidateId')::uuid,(p_action->>'propertyId')::uuid);
    return eid;
  end if;
  eid:=kw_community.cribwise_community_write_v23(p_action);
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;

-- KW-910: explicit comparison evidence states.
create table kw_community.comparison_enrichment (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.cribwise_properties on delete cascade,
  comparison_id uuid,
  attribute_id text,
  state text not null check(state in ('reported','missing','conflicting','insufficient')),
  evidence_count integer not null default 0 check(evidence_count>=0),
  sample_size integer not null default 0 check(sample_size>=0),
  observed_from timestamptz,
  observed_until timestamptz,
  summary text not null check(length(btrim(summary)) between 1 and 600),
  explanation text not null check(length(btrim(explanation)) between 1 and 1200),
  limitation text not null check(length(btrim(limitation)) between 1 and 600),
  processing_version text not null check(processing_version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  created_at timestamptz not null default clock_timestamp(),
  unique(property_id,comparison_id,attribute_id,processing_version)
);
revoke all on kw_community.comparison_enrichment from public,anon,authenticated;
alter table kw_community.comparison_enrichment enable row level security;

create function kw_community.set_comparison_enrichment(
  p_property uuid,p_comparison uuid,p_attribute text,p_state text,
  p_evidence integer,p_sample integer,p_summary text,p_explanation text,p_limitation text
) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); result uuid;
begin
  if who is null or p_property is null
    or p_state not in ('reported','missing','conflicting','insufficient')
    or p_evidence<0 or p_sample<0
    or length(btrim(p_summary)) not between 1 and 600
    or length(btrim(p_explanation)) not between 1 and 1200
    or length(btrim(p_limitation)) not between 1 and 600
    then raise exception 'Unavailable comparison enrichment'; end if;
  insert into kw_community.comparison_enrichment(
    property_id,comparison_id,attribute_id,state,evidence_count,sample_size,
    summary,explanation,limitation,processing_version)
    values(p_property,p_comparison,p_attribute,p_state,p_evidence,p_sample,
      btrim(p_summary),btrim(p_explanation),btrim(p_limitation),'kw910.1')
  on conflict(property_id,comparison_id,attribute_id,processing_version) do update set
    state=excluded.state,evidence_count=excluded.evidence_count,sample_size=excluded.sample_size,
    summary=excluded.summary,explanation=excluded.explanation,limitation=excluded.limitation,
    created_at=clock_timestamp()
  returning id into result;
  return result;
end $$;
revoke all on function kw_community.set_comparison_enrichment(uuid,uuid,text,text,integer,integer,text,text,text)
  from public,anon,authenticated;

-- KW-911: separate synthetic and human-reviewed evaluation results.
create table kw_community.evaluation_runs (
  id uuid primary key default gen_random_uuid(),
  dataset_kind text not null check(dataset_kind in ('synthetic','human_annotated','mixed')),
  task text not null check(task in (
    'extraction_precision','extraction_recall','entity_matching','numerical_extraction',
    'duplicate_detection','contradiction_detection','moderation','evidence_attribution',
    'user_understanding','decision_quality')),
  metric text not null check(length(btrim(metric)) between 1 and 80),
  value numeric not null check(value between 0 and 1),
  sample_size integer not null check(sample_size>0),
  dataset_hash text not null check(length(dataset_hash)=64),
  model_id text,
  prompt_version text,
  schema_version text,
  rules_version text,
  human_reviewed boolean not null default false,
  limitations text not null check(length(btrim(limitations)) between 1 and 600),
  created_at timestamptz not null default clock_timestamp(),
  unique(dataset_kind,task,metric,dataset_hash,rules_version)
);
create index evaluation_lookup
  on kw_community.evaluation_runs(dataset_kind,task,created_at desc);
revoke all on kw_community.evaluation_runs from public,anon,authenticated;
alter table kw_community.evaluation_runs enable row level security;

create function kw_community.record_evaluation_run(
  p_dataset_kind text,p_task text,p_metric text,p_value numeric,p_sample integer,
  p_dataset_hash text,p_model text,p_prompt text,p_schema text,p_rules text,
  p_human boolean,p_limitations text
) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); result uuid;
begin
  if who is null or not exists(select from kw_community.members where account=who and moderator)
    or p_dataset_kind not in ('synthetic','human_annotated','mixed')
    or p_task not in ('extraction_precision','extraction_recall','entity_matching','numerical_extraction',
      'duplicate_detection','contradiction_detection','moderation','evidence_attribution',
      'user_understanding','decision_quality')
    or p_value not between 0 and 1 or p_sample<1 or length(p_dataset_hash)<>64
    or length(btrim(p_limitations)) not between 1 and 600
    then raise exception 'Unavailable evaluation run'; end if;
  insert into kw_community.evaluation_runs(
    dataset_kind,task,metric,value,sample_size,dataset_hash,model_id,prompt_version,
    schema_version,rules_version,human_reviewed,limitations)
    values(p_dataset_kind,p_task,p_metric,p_value,p_sample,p_dataset_hash,p_model,p_prompt,
      p_schema,p_rules,p_human,btrim(p_limitations))
  on conflict(dataset_kind,task,metric,dataset_hash,rules_version) do update set
    value=excluded.value,sample_size=excluded.sample_size,model_id=excluded.model_id,
    prompt_version=excluded.prompt_version,schema_version=excluded.schema_version,
    human_reviewed=excluded.human_reviewed,limitations=excluded.limitations,
    created_at=clock_timestamp()
  returning id into result;
  return result;
end $$;
revoke all on function kw_community.record_evaluation_run(text,text,text,numeric,integer,text,text,text,text,text,boolean,text)
  from public,anon,authenticated;

commit;
