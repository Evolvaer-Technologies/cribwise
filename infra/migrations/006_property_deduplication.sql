-- Administrative only. A request adds one event and one KW-304 decision.
create table private.cribwise_merge_events (
  request_id uuid primary key,
  previous_request uuid unique references private.cribwise_merge_events(request_id) on delete cascade,
  decision_id uuid unique not null references public.cribwise_property_match_decisions(id) on delete cascade,
  operation text not null check (operation in ('queue','reject','merge','reverse')),
  reviewer name not null default session_user,
  recorded_at timestamptz not null default clock_timestamp(),
  check ((operation='queue') = (previous_request is null))
);
alter table private.cribwise_merge_events enable row level security;

create view private.cribwise_merge_history as
select e.*, d.scope_id,d.subject_id as alias_id,d.candidate_id as canonical_id,
       d.level,d.reason,d.evidence_id,d.evidence_revision
from private.cribwise_merge_events e
join public.cribwise_property_match_decisions d on d.id=e.decision_id;

create view private.cribwise_duplicate_queue as
select h.* from private.cribwise_merge_history h
where operation='queue' and not exists (
  select from private.cribwise_merge_events n where n.previous_request=h.request_id);

create view private.cribwise_property_aliases as
select h.* from private.cribwise_merge_history h
where operation='merge' and not exists (
  select from private.cribwise_merge_events n where n.previous_request=h.request_id);

revoke all on private.cribwise_merge_events,private.cribwise_merge_history,
  private.cribwise_duplicate_queue,private.cribwise_property_aliases from public,anon,authenticated;

-- Invoker rights. Only the database administrator is provisioned for this workflow.
create function private.cribwise_review_duplicate(
  p_request uuid, p_operation text, p_alias uuid, p_canonical uuid,
  p_evidence uuid, p_revision integer, p_reason text, p_previous uuid default null
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
  a public.cribwise_properties;
  b public.cribwise_properties;
  prior private.cribwise_merge_history;
  decision uuid;
  scope uuid;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Review requires read committed';
  end if;
  -- Serialize review transitions in a scope, including requests with different keys.
  select s.id into strict scope from public.cribwise_property_scopes s
    join public.cribwise_properties p on p.scope_id=s.id where p.id=p_alias for update of s;
  select * into prior from private.cribwise_merge_history where request_id=p_request;
  if found then
    if (prior.operation,prior.alias_id,prior.canonical_id,prior.evidence_id,prior.evidence_revision,
        prior.reason,prior.previous_request,prior.reviewer)
      is distinct from (p_operation,p_alias,p_canonical,p_evidence,p_revision,p_reason,p_previous,session_user)
    then raise exception 'Request key reused'; end if;
    return prior.request_id;
  end if;

  select * into strict a from public.cribwise_properties where id=p_alias for update;
  select * into strict b from public.cribwise_properties where id=p_canonical and scope_id=scope for update;
  if a.scope_id<>scope or a.id=b.id or a.level<>b.level then raise exception 'Incompatible scope or level'; end if;
  if p_operation='queue' then
    select * into prior from private.cribwise_duplicate_queue
      where alias_id in (a.id,b.id) and canonical_id in (a.id,b.id);
    if found then return prior.request_id; end if;
  else
    select * into strict prior from private.cribwise_merge_history where request_id=p_previous;
    if prior.alias_id<>a.id or prior.canonical_id<>b.id or
       prior.operation<>(case when p_operation='reverse' then 'merge' else 'queue' end)
       or exists(select from private.cribwise_merge_events where previous_request=p_previous)
    then raise exception 'Invalid review transition'; end if;
    if p_operation='reverse' and (prior.evidence_id,prior.evidence_revision) is distinct from (p_evidence,p_revision)
    then raise exception 'Reversal must reference original evidence'; end if;
  end if;

  perform from public.cribwise_evidence_records where scope_id=scope and property_id in (a.id,b.id)
    and id=p_evidence and revision=p_revision for share;
  if not found then raise exception 'Unrelated evidence'; end if;

  if p_operation in ('queue','merge') then
    if a.retired_at is not null or b.retired_at is not null or exists (
      select from private.cribwise_property_aliases where alias_id in (a.id,b.id) or canonical_id in (a.id,b.id)
    ) then raise exception 'Property unavailable for review'; end if;
  end if;

  if p_operation='merge' then
    if a.parent_id is distinct from b.parent_id or
      (a.physical_type<>b.physical_type and 'unknown' not in (a.physical_type,b.physical_type))
    then raise exception 'Incompatible property hierarchy'; end if;
    if exists (select from public.cribwise_evidence_records where id=p_evidence and
      (revision>p_revision or (revision=p_revision and (verification in ('withdrawn','superseded','disputed')
      or target_match='rejected' or valid_until<=clock_timestamp() or valid_from>clock_timestamp()))))
    then raise exception 'Review evidence is no longer current'; end if;

    perform from public.cribwise_property_addresses where property_id in (a.id,b.id) for share;
    perform from public.cribwise_property_identifiers where property_id in (a.id,b.id) for share;
    -- Require positive unit agreement, even when no conflict has been reported.
    if exists (
      with labels as (
        select property_id, 'unit' as key,lower(trim(unit_identifier)) as label
        from public.cribwise_property_addresses where property_id in (a.id,b.id)
          and (valid_until is null or valid_until>clock_timestamp())
        union all
        select property_id,case when kind='unit' then 'unit' else kind||':'||namespace end,
          case when kind='unit' then lower(trim(value)) else value end
        from public.cribwise_property_identifiers where property_id in (a.id,b.id)
          and retired_at is null and kind in ('unit','registry','building')
      )
      select from labels where nullif(label,'') is not null group by key having count(distinct label)>1
    ) then raise exception 'Conflicting identifiers'; end if;
    if exists (
      select from public.cribwise_property_addresses
      where property_id in (a.id,b.id) and (valid_until is null or valid_until>clock_timestamp())
      having count(distinct nullif(lower(trim(building_identifier)),''))>1
          or count(distinct nullif(lower(trim(building_number)),''))>1
          or count(distinct nullif(lower(replace(postcode,' ','')),''))>1
    ) then raise exception 'Conflicting building addresses'; end if;
    -- Equal text from unrelated source namespaces is insufficient.
    if a.level<>'building' and not exists (
      with keys as (
        select property_id, 'address' as key from public.cribwise_property_addresses
        where property_id in (a.id,b.id) and nullif(trim(unit_identifier),'') is not null
          and (valid_until is null or valid_until>clock_timestamp())
        union all
        select property_id, 'unit:'||namespace from public.cribwise_property_identifiers
        where property_id in (a.id,b.id) and kind='unit' and retired_at is null
      )
      select from keys group by key having count(distinct property_id)=2
    ) then raise exception 'Missing unit identity'; end if;
  end if;

  insert into public.cribwise_property_match_decisions
    (scope_id,subject_id,candidate_id,level,decision,reason,evidence_id,evidence_revision)
  values (scope,a.id,b.id,a.level,case p_operation when 'queue' then 'pending'
    when 'merge' then 'accepted' else 'rejected' end,p_reason,p_evidence,p_revision)
  returning id into decision;
  insert into private.cribwise_merge_events(request_id,previous_request,decision_id,operation)
    values (p_request,p_previous,decision,p_operation);

  if p_operation in ('merge','reverse') then
    -- Scope-wide invalidation includes secondary dependencies and descendant units.
    update public.cribwise_derived_intelligence set invalidated_at=greatest(clock_timestamp(),generated_at)
      where scope_id=scope and invalidated_at is null;
  end if;
  return p_request;
end;
$$;
revoke all on function private.cribwise_review_duplicate(uuid,text,uuid,uuid,uuid,integer,text,uuid)
  from public,anon,authenticated;
