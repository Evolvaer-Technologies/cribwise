begin;

do $$
begin
  if to_regclass('kw_community.taxonomy_versions') is null
    or to_regclass('kw_community.taxonomy_attributes') is null
    or to_regclass('kw_community.extraction_candidates') is null
    or to_regclass('kw_community.entity_resolution_jobs') is null
  then
    raise exception 'KW-902/KW-903 prerequisites missing: apply migrations 019-021 before migration 022';
  end if;
end $$;

-- KW-904: taxonomy-aware evidence validation.
create table kw_community.validation_decisions (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references kw_community.extraction_candidates on delete cascade,
  rule_version text not null check(rule_version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  taxonomy_version text not null references kw_community.taxonomy_versions(version),
  status text not null check(status in ('valid','review','rejected','withdrawn')),
  value_status text not null check(value_status in ('known','unknown','implausible','malformed','unclassified')),
  unit_status text not null check(unit_status in ('valid','missing','invalid','unknown')),
  identity_status text not null check(identity_status in ('confirmed','ambiguous','unresolved','not_applicable')),
  date_status text not null check(date_status in ('valid','missing','future','invalid','unknown')),
  context_status text not null check(context_status in ('complete','partial','missing','unknown')),
  support_status text not null check(support_status in ('supported','weak','missing','contradictory')),
  sensitivity text not null check(sensitivity in ('low','standard','personal','sensitive','high_risk')),
  evidence jsonb not null default '[]',
  reason text not null check(length(btrim(reason)) between 1 and 600),
  reviewed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique(candidate_id,rule_version,taxonomy_version),
  check(jsonb_typeof(evidence)='array')
);
create index validation_candidate on kw_community.validation_decisions(candidate_id,status,created_at desc);
revoke all on kw_community.validation_decisions from public,anon,authenticated;
alter table kw_community.validation_decisions enable row level security;

create function kw_community.validate_extraction_candidate(p_candidate uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  c kw_community.extraction_candidates;
  tc kw_community.taxonomy_classifications;
  attr kw_community.taxonomy_attributes;
  resolution kw_community.entity_resolution_jobs;
  rule text := 'kw904.1';
  taxonomy text;
  value_status text := 'unknown';
  unit_status text := 'unknown';
  identity_status text := 'not_applicable';
  date_status text := 'unknown';
  context_status text := 'unknown';
  support_status text := 'missing';
  sensitivity text := 'standard';
  status text := 'review';
  reason text;
  decision uuid;
begin
  select * into c from kw_community.extraction_candidates where id=p_candidate;
  if not found then raise exception 'Candidate unavailable'; end if;
  select * into tc from kw_community.taxonomy_classifications
    where candidate_id=p_candidate order by classified_at desc limit 1;
  if found then taxonomy:=tc.taxonomy_version;
  else
    select version into taxonomy from kw_community.taxonomy_versions
      where status='active' order by effective_at desc limit 1;
  end if;
  if tc.attribute_id is not null then
    select * into attr from kw_community.taxonomy_attributes
      where taxonomy_version=taxonomy and attribute_id=tc.attribute_id;
  end if;
  if tc.status='ambiguous' or tc.status='unclassified' or tc.status='unknown' then
    value_status:='unclassified';
  elsif c.value is null then
    value_status:='unknown';
  elsif jsonb_typeof(c.value) in ('object','string','number','boolean','array') then
    value_status:='known';
  else value_status:='malformed'; end if;
  if attr.attribute_id is not null then
    if c.unit is null and jsonb_array_length(attr.valid_units)>0 then unit_status:='missing';
    elsif c.unit is null then unit_status:='unknown';
    elsif attr.valid_units ? c.unit then unit_status:='valid';
    else unit_status:='invalid'; end if;
    sensitivity:=attr.sensitivity;
  else unit_status:='unknown'; end if;
  select * into resolution from kw_community.entity_resolution_jobs where candidate_id=p_candidate;
  if found then
    identity_status:=case resolution.status
      when 'resolved' then 'confirmed'
      when 'ambiguous' then 'ambiguous'
      when 'unresolved' then 'unresolved'
      else 'ambiguous' end;
  end if;
  if c.period_from is null and c.period_to is null then date_status:='missing';
  elsif c.period_from>clock_timestamp() or c.period_to>clock_timestamp() then date_status:='future';
  elsif c.period_from is not null and c.period_to is not null and c.period_from>c.period_to
    then date_status:='invalid';
  else date_status:='valid'; end if;
  if c.household_context is null then context_status:='missing';
  elsif jsonb_typeof(c.household_context)='object' then context_status:='partial';
  else context_status:='unknown'; end if;
  if jsonb_array_length(c.supporting_references)>0 then support_status:='supported';
  elsif c.raw_text_reference is not null then support_status:='weak';
  end if;
  if attr.attribute_id is not null
    and c.value is not null
    and c.unit is not null
    and unit_status='valid'
    and identity_status='confirmed'
    and date_status='valid'
    and support_status in ('supported','weak')
    then status:='valid';
  elsif sensitivity='sensitive' or sensitivity='personal' or unit_status='invalid'
    or identity_status='ambiguous' or identity_status='unresolved'
    or value_status='malformed' or date_status='future' or date_status='invalid'
    then status:='review';
  elsif value_status='unclassified' or value_status='unknown'
    then status:='review';
  else status:='review'; end if;
  reason:=case status
    when 'valid' then 'Observation passed taxonomy, identity, date, unit and support checks.'
    else 'Observation requires review: '||
      coalesce(value_status,'unknown')||' value, '||
      coalesce(unit_status,'unknown')||' unit, '||
      coalesce(identity_status,'ambiguous')||' identity.' end;
  insert into kw_community.validation_decisions(
    candidate_id,rule_version,taxonomy_version,status,value_status,unit_status,
    identity_status,date_status,context_status,support_status,sensitivity,evidence,reason)
    values(p_candidate,rule,taxonomy,status,value_status,unit_status,
      identity_status,date_status,context_status,support_status,sensitivity,
      jsonb_build_array(
        jsonb_build_object('rule',rule,'taxonomy',taxonomy,'candidate',p_candidate),
        jsonb_build_object('sourceRevision',c.source_revision,'statementType',c.statement_type)),
      reason)
    on conflict(candidate_id,rule_version,taxonomy_version) do update set
      status=excluded.status,value_status=excluded.value_status,unit_status=excluded.unit_status,
      identity_status=excluded.identity_status,date_status=excluded.date_status,
      context_status=excluded.context_status,support_status=excluded.support_status,
      sensitivity=excluded.sensitivity,evidence=excluded.evidence,reason=excluded.reason,
      created_at=clock_timestamp()
    returning id into decision;
  if sensitivity in ('sensitive','personal','high_risk')
    or status='review' then
    perform from kw_community.members m where m.account=kw_community.viewer() and m.moderator;
  end if;
  return decision;
end $$;
revoke all on function kw_community.validate_extraction_candidate(uuid) from public,anon,authenticated;

-- KW-905: independent corroboration, duplicate-aware.
create table kw_community.corroboration_decisions (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references kw_community.extraction_candidates on delete cascade,
  comparable_candidate_id uuid not null references kw_community.extraction_candidates on delete cascade,
  rule_version text not null check(rule_version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  result text not null check(result in ('independent','repeated_publication','duplicate','insufficient','withdrawn')),
  confidence integer not null check(confidence between 0 and 100),
  evidence jsonb not null default '[]',
  reason text not null check(length(btrim(reason)) between 1 and 600),
  created_at timestamptz not null default clock_timestamp(),
  check(candidate_id<>comparable_candidate_id),
  unique(candidate_id,comparable_candidate_id,rule_version),
  check(jsonb_typeof(evidence)='array')
);
create index corroboration_candidate on kw_community.corroboration_decisions(candidate_id,result,confidence desc);
revoke all on kw_community.corroboration_decisions from public,anon,authenticated;
alter table kw_community.corroboration_decisions enable row level security;

create function kw_community.assess_corroboration(p_candidate uuid,p_comparable uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare a kw_community.extraction_candidates; b kw_community.extraction_candidates;
ra kw_community.entity_resolution_jobs; rb kw_community.entity_resolution_jobs;
result text; confidence integer; evidence jsonb; reason text; decision uuid;
begin
  if p_candidate=p_comparable then raise exception 'Duplicate comparison'; end if;
  select * into a from kw_community.extraction_candidates where id=p_candidate;
  select * into b from kw_community.extraction_candidates where id=p_comparable;
  if not found or a.entry_id=b.entry_id then raise exception 'Candidates unavailable'; end if;
  select * into ra from kw_community.entity_resolution_jobs where candidate_id=p_candidate;
  select * into rb from kw_community.entity_resolution_jobs where candidate_id=p_comparable;
  if ra.resolved_property_id is null or rb.resolved_property_id is null
    or ra.resolved_property_id<>rb.resolved_property_id
    or a.attribute is distinct from b.attribute
    or ra.requires_confirmation or rb.requires_confirmation
    then result:='insufficient'; confidence:=0;
  elsif lower(coalesce(a.raw_text_reference,''))=lower(coalesce(b.raw_text_reference,''))
    and nullif(coalesce(a.raw_text_reference,''),'') is not null
    then result:='duplicate'; confidence:=95;
  elsif a.value is not distinct from b.value
    and (a.period_from is not distinct from b.period_from)
    then
      result:='repeated_publication';
      confidence:=40;
      if (select count(distinct e.author)
          from kw_community.entries e
          where e.id in (a.entry_id,b.entry_id))>=2
        then result:='independent'; confidence:=75; end if;
  else
    result:='insufficient'; confidence:=20;
  end if;
  evidence:=jsonb_build_array(
    jsonb_build_object('propertyId',ra.resolved_property_id,'attribute',a.attribute,
      'periodFrom',a.period_from,'periodTo',a.period_to,
      'sourceCandidate',p_candidate,'comparableCandidate',p_comparable,
      'sameValue',a.value is not distinct from b.value,
      'sameEntry',a.entry_id=b.entry_id),
    jsonb_build_object('rule','kw905.1','independentSourceCheck',true));
  reason:=case result
    when 'independent' then 'Comparable, independently associated sources support the same claim.'
    when 'repeated_publication' then 'Comparable text or timing may reflect repeated publication rather than independent corroboration.'
    when 'duplicate' then 'Candidates share the same underlying text reference.'
    else 'Insufficient comparable subject, attribute, period or resolved identity evidence.' end;
  insert into kw_community.corroboration_decisions(
    candidate_id,comparable_candidate_id,rule_version,result,confidence,evidence,reason)
    values(p_candidate,p_comparable,'kw905.1',result,confidence,evidence,reason)
    on conflict(candidate_id,comparable_candidate_id,rule_version) do update set
      result=excluded.result,confidence=excluded.confidence,evidence=excluded.evidence,
      reason=excluded.reason,created_at=clock_timestamp()
    returning id into decision;
  return decision;
end $$;
revoke all on function kw_community.assess_corroboration(uuid,uuid) from public,anon,authenticated;

-- KW-906: contradiction detection with unresolved review tasks.
create table kw_community.contradiction_tasks (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references kw_community.extraction_candidates on delete cascade,
  comparable_candidate_id uuid not null references kw_community.extraction_candidates on delete cascade,
  rule_version text not null check(rule_version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  status text not null default 'open'
    check(status in ('open','review','resolved','preserved','withdrawn')),
  conflict_kind text not null check(conflict_kind in (
    'material','different_property','different_unit','different_period','different_household',
    'different_tariff','weather','preference','improvement','unresolved')),
  evidence jsonb not null default '[]',
  reason text not null check(length(btrim(reason)) between 1 and 600),
  resolution text,
  resolved_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique(candidate_id,comparable_candidate_id,rule_version),
  check(candidate_id<>comparable_candidate_id),
  check(jsonb_typeof(evidence)='array')
);
create index contradiction_queue on kw_community.contradiction_tasks(status,conflict_kind,created_at desc);
revoke all on kw_community.contradiction_tasks from public,anon,authenticated;
alter table kw_community.contradiction_tasks enable row level security;

create function kw_community.assess_contradiction(p_candidate uuid,p_comparable uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare a kw_community.extraction_candidates; b kw_community.extraction_candidates;
ra kw_community.entity_resolution_jobs; rb kw_community.entity_resolution_jobs;
kind text; reason text; evidence jsonb; task uuid;
begin
  if p_candidate=p_comparable then raise exception 'Duplicate comparison'; end if;
  select * into a from kw_community.extraction_candidates where id=p_candidate;
  select * into b from kw_community.extraction_candidates where id=p_comparable;
  if not found or a.attribute is distinct from b.attribute
    then raise exception 'Candidates unavailable'; end if;
  select * into ra from kw_community.entity_resolution_jobs where candidate_id=p_candidate;
  select * into rb from kw_community.entity_resolution_jobs where candidate_id=p_comparable;
  if ra.resolved_property_id is null or rb.resolved_property_id is null
    or ra.resolved_property_id<>rb.resolved_property_id
    then kind:='different_property'; reason:='Candidates do not resolve to the same confirmed property.';
  elsif ra.resolved_level is distinct from rb.resolved_level
    then kind:='different_unit'; reason:='Candidates resolve to different entity levels or units.';
  elsif a.period_from is distinct from b.period_from or a.period_to is distinct from b.period_to
    then kind:='different_period'; reason:='Observations cover different periods.';
  elsif a.household_context is distinct from b.household_context
    then kind:='different_household'; reason:='Household context differs.';
  elsif a.value is not distinct from b.value
    then kind:='unresolved'; reason:='No material conflict; preserve both observations.';
  else
    kind:='material'; reason:='Comparable resolved subject, attribute and period contain materially differing values.';
  end if;
  evidence:=jsonb_build_array(
    jsonb_build_object('candidate',p_candidate,'value',a.value,'periodFrom',a.period_from,
      'periodTo',a.period_to,'householdContext',a.household_context,
      'propertyId',ra.resolved_property_id,'level',ra.resolved_level),
    jsonb_build_object('candidate',p_comparable,'value',b.value,'periodFrom',b.period_from,
      'periodTo',b.period_to,'householdContext',b.household_context,
      'propertyId',rb.resolved_property_id,'level',rb.resolved_level),
    jsonb_build_object('rule','kw906.1','explanation',reason));
  insert into kw_community.contradiction_tasks(
    candidate_id,comparable_candidate_id,rule_version,status,conflict_kind,evidence,reason)
    values(p_candidate,p_comparable,'kw906.1',
      case when kind='material' then 'open' else 'preserved' end,
      kind,evidence,reason)
    on conflict(candidate_id,comparable_candidate_id,rule_version) do update set
      status=excluded.status,conflict_kind=excluded.conflict_kind,evidence=excluded.evidence,
      reason=excluded.reason,resolution=null,resolved_at=null,created_at=clock_timestamp()
    returning id into task;
  return task;
end $$;
revoke all on function kw_community.assess_contradiction(uuid,uuid) from public,anon,authenticated;

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v20;
alter function public.cribwise_community_read_v20(jsonb) set schema kw_community;
alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v20;
alter function public.cribwise_community_write_v20(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); result jsonb;
begin
  if p_query->>'tab'='EvidenceReview' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'validationId',v.id,'candidateId',v.candidate_id,'status',v.status,
      'sensitivity',v.sensitivity,'valueStatus',v.value_status,'unitStatus',v.unit_status,
      'identityStatus',v.identity_status,'dateStatus',v.date_status,
      'contextStatus',v.context_status,'supportStatus',v.support_status,
      'reason',v.reason,'evidence',v.evidence) order by v.created_at desc,v.id),'[]')
      from kw_community.validation_decisions v
      where v.status='review');
  elsif p_query->>'tab'='Contradictions' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'taskId',t.id,'candidateId',t.candidate_id,'comparableCandidateId',t.comparable_candidate_id,
      'status',t.status,'conflictKind',t.conflict_kind,'reason',t.reason,'evidence',t.evidence)
      order by t.created_at desc,t.id),'[]')
      from kw_community.contradiction_tasks t);
  end if;
  result:=kw_community.cribwise_community_read_v20(p_query);
  return result;
end $$;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare eid uuid; who uuid := kw_community.viewer();
begin
  if p_action->>'op'='validate_candidate' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:=kw_community.validate_extraction_candidate((p_action->>'candidateId')::uuid);
    return eid;
  elsif p_action->>'op'='corroborate_candidates' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:=kw_community.assess_corroboration(
      (p_action->>'candidateId')::uuid,(p_action->>'comparableCandidateId')::uuid);
    return eid;
  elsif p_action->>'op'='contradiction_review' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:=kw_community.assess_contradiction(
      (p_action->>'candidateId')::uuid,(p_action->>'comparableCandidateId')::uuid);
    return eid;
  end if;
  eid:=kw_community.cribwise_community_write_v20(p_action);
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
