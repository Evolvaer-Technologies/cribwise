begin;

-- KW-902: deterministic, auditable entity resolution.
create table kw_community.entity_resolution_jobs (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references kw_community.extraction_candidates on delete cascade,
  status text not null default 'queued'
    check(status in ('queued','resolved','ambiguous','unresolved','withdrawn')),
  resolved_property_id uuid references public.cribwise_properties on delete set null,
  resolved_level text check(resolved_level in ('building','dwelling','room','geography','transport')),
  match_priority integer check(match_priority between 1 and 7),
  evidence jsonb not null default '[]',
  confidence integer not null default 0 check(confidence between 0 and 100),
  requires_confirmation boolean not null default true,
  source_revision integer not null check(source_revision>0),
  resolved_at timestamptz,
  updated_at timestamptz not null default clock_timestamp(),
  correction_of uuid references kw_community.entity_resolution_jobs(id) on delete set null,
  unique(candidate_id),
  check(jsonb_typeof(evidence)='array')
);
create table kw_community.entity_resolution_candidates (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references kw_community.entity_resolution_jobs on delete cascade,
  property_id uuid references public.cribwise_properties on delete cascade,
  level text not null check(level in ('building','dwelling','room','geography','transport')),
  evidence jsonb not null,
  confidence integer not null check(confidence between 0 and 100),
  priority integer not null check(priority between 1 and 7),
  decision text not null check(decision in ('exact','strong','possible','unresolved','contradictory')),
  created_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(evidence)='array')
);
create index entity_resolution_status on kw_community.entity_resolution_jobs(status,resolved_level);
create index entity_resolution_property on kw_community.entity_resolution_jobs(resolved_property_id,status);
create index entity_resolution_candidates_job on kw_community.entity_resolution_candidates(job_id,confidence desc);
revoke all on kw_community.entity_resolution_jobs,kw_community.entity_resolution_candidates
  from public,anon,authenticated;
alter table kw_community.entity_resolution_jobs enable row level security;
alter table kw_community.entity_resolution_candidates enable row level security;

-- Explicit and user-confirmed associations are authoritative.
create function kw_community.create_entity_resolution(p_candidate uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  candidate kw_community.extraction_candidates;
  job_id uuid;
  explicit_property uuid;
  canonical_property uuid;
  priority integer;
  evidence jsonb;
  candidate_count integer;
begin
  select * into candidate from kw_community.extraction_candidates where id=p_candidate;
  if not found then raise exception 'Candidate unavailable'; end if;
  insert into kw_community.entity_resolution_jobs(candidate_id,source_revision)
    values(p_candidate,candidate.source_revision)
    on conflict(candidate_id) do update set updated_at=clock_timestamp()
    returning id into job_id;

  select l.property_id,t.canonical_id into explicit_property,canonical_property
    from kw_community.property_links l
    join kw_community.targets t on t.id=l.property_id
    where l.entry_id=candidate.entry_id;

  if explicit_property is not null then
    priority:=2;
    evidence:=jsonb_build_array(
      jsonb_build_object('kind','authorised_property_link','entryId',candidate.entry_id));
    update kw_community.entity_resolution_jobs set status='resolved',
      resolved_property_id=coalesce(canonical_property,explicit_property),
      resolved_level=(select level from kw_community.targets where id=coalesce(explicit_property,canonical_property)),
      match_priority=priority,evidence=evidence,confidence=100,
      requires_confirmation=false,resolved_at=clock_timestamp()
      where id=job_id;
    delete from kw_community.entity_resolution_candidates where job_id=job_id;
    insert into kw_community.entity_resolution_candidates(
      job_id,property_id,level,evidence,confidence,priority,decision)
    values(job_id,coalesce(canonical_property,explicit_property),
      'building',evidence,100,priority,'exact');
    return job_id;
  end if;

  -- Deterministic transport/geography subject matching only.
  evidence:=jsonb_build_array(
    jsonb_build_object('kind','text_subject','subject',candidate.subject,
      'method','deterministic','identifier','none'));
  if candidate.subject is null or btrim(candidate.subject)='' then
    update kw_community.entity_resolution_jobs set status='unresolved',
      resolved_property_id=null,match_priority=7,evidence=evidence,confidence=0,
      requires_confirmation=true,updated_at=clock_timestamp()
      where id=job_id;
    return job_id;
  end if;
  if candidate.subject ~* '^[A-Z]{1,2}[0-9][0-9A-Z]? ?[0-9][A-Z]{2}$' then
    update kw_community.entity_resolution_jobs set status='unresolved',
      resolved_property_id=null,match_priority=7,
      evidence=jsonb_build_array(jsonb_build_object('kind','postcode_only','method','blocked')),
      confidence=0,requires_confirmation=true,updated_at=clock_timestamp()
      where id=job_id;
    return job_id;
  end if;

  -- Address IDs and listing relationships are deterministic; postcode-only text is never an entity.
  delete from kw_community.entity_resolution_candidates where job_id=job_id;
  if candidate.subject ~* '^[0-9a-f]{8}-[0-9a-f-]{27,36}$' then
    insert into kw_community.entity_resolution_candidates(
      job_id,property_id,level,evidence,confidence,priority,decision)
    select job_id,p.id,p.level,
      jsonb_build_array(jsonb_build_object('kind','authorised_entity_id','method','deterministic','subject',candidate.subject)),
      100,1,'exact'
    from public.cribwise_properties p
    where p.id=(candidate.subject)::uuid and p.retired_at is null;
  end if;
  insert into kw_community.entity_resolution_candidates(
    job_id,property_id,level,evidence,confidence,priority,decision)
  select job_id,i.property_id,p.level,
    jsonb_build_array(jsonb_build_object('kind','authoritative_identifier','method','deterministic',
      'namespace',i.namespace,'value',i.value)),
    95,3,'exact'
  from public.cribwise_property_identifiers i
  join public.cribwise_properties p on p.scope_id=i.scope_id and p.id=i.property_id
  where i.retired_at is null and i.kind in ('registry','provider','building','unit')
    and lower(btrim(i.value))=lower(btrim(candidate.subject))
    and p.retired_at is null
  ;
  insert into kw_community.entity_resolution_candidates(
    job_id,property_id,level,evidence,confidence,priority,decision)
  select job_id,a.property_id,p.level,
    jsonb_build_array(jsonb_build_object('kind','normalised_full_address','method','deterministic',
      'postcode',a.postcode,'street',a.street,'unit',a.unit_identifier)),
    case when a.unit_identifier is not null then 90 else 75 end,
    4,
    case when a.unit_identifier is not null then 'strong' else 'possible' end
  from public.cribwise_property_addresses a
  join public.cribwise_properties p on p.scope_id=a.scope_id and p.id=a.property_id
  where p.retired_at is null
    and a.valid_until is null
    and lower(regexp_replace(concat_ws(' ',
      a.building_number,a.building_name,a.building_identifier,a.street,a.locality,a.postcode,a.unit_identifier),
      '[[:punct:][:space:]]+','','g'))=
      lower(regexp_replace(candidate.subject,'[[:punct:][:space:]]+','','g'))
  limit 20;
  insert into kw_community.entity_resolution_candidates(
    job_id,property_id,level,evidence,confidence,priority,decision)
  select job_id,o.property_id,p.level,
    jsonb_build_array(jsonb_build_object('kind','verified_listing_relationship','method','deterministic',
      'listingId',o.listing_id)),
    85,5,'strong'
  from public.cribwise_rental_offers o
  join public.cribwise_properties p on p.scope_id=o.scope_id and p.id=o.property_id
  join public.cribwise_listings l on l.id=o.listing_id and l.published
  where lower(l.listing_url)=lower(btrim(candidate.subject))
    and p.retired_at is null
  limit 20;

  select count(*) into candidate_count
    from kw_community.entity_resolution_candidates where job_id=job_id;
  if candidate_count=0 then
    update kw_community.entity_resolution_jobs set status='unresolved',
      resolved_property_id=null,match_priority=7,evidence=evidence,confidence=0,
      requires_confirmation=true,updated_at=clock_timestamp()
      where id=job_id;
  elsif candidate_count=1 then
    update kw_community.entity_resolution_jobs j set status='ambiguous',
      resolved_property_id=c.property_id,match_priority=c.priority,
      evidence=c.evidence,confidence=c.confidence,
      requires_confirmation=(c.level in ('dwelling','room') or c.decision='possible'),
      updated_at=clock_timestamp()
      from kw_community.entity_resolution_candidates c
      where j.id=job_id and c.job_id=job_id;
  else
    update kw_community.entity_resolution_jobs set status='ambiguous',
      resolved_property_id=null,match_priority=7,evidence=evidence,confidence=0,
      requires_confirmation=true,updated_at=clock_timestamp()
      where id=job_id;
  end if;
  return job_id;
end $$;
revoke all on function kw_community.create_entity_resolution(uuid) from public,anon,authenticated;

create function kw_community.confirm_entity_resolution(
  p_job uuid,p_property uuid,p_level text,p_reason text
) returns uuid language plpgsql security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); job kw_community.entity_resolution_jobs;
candidate kw_community.extraction_candidates;
begin
  if who is null or p_property is null or p_level not in ('building','dwelling','room','geography','transport')
    or length(btrim(p_reason)) not between 1 and 600
    then raise exception 'Unavailable'; end if;
  select * into job from kw_community.entity_resolution_jobs where id=p_job for update;
  if not found then raise exception 'Unavailable'; end if;
  select * into candidate from kw_community.extraction_candidates where id=job.candidate_id;
  if not exists(select from kw_community.property_links l
    join kw_community.targets t on t.id=l.property_id
    where l.entry_id=candidate.entry_id and t.canonical_id=p_property)
    and not exists(select from kw_community.members m where m.account=who and m.moderator)
    then raise exception 'Confirmation unavailable'; end if;
  update kw_community.entity_resolution_jobs set status='resolved',
    resolved_property_id=p_property,resolved_level=p_level,match_priority=2,
    evidence=jsonb_build_array(jsonb_build_object(
      'kind','user_confirmed','reviewer',who,'reason',btrim(p_reason))),
    confidence=100,requires_confirmation=false,resolved_at=clock_timestamp(),
    updated_at=clock_timestamp()
    where id=p_job;
  return p_job;
end $$;
revoke all on function kw_community.confirm_entity_resolution(uuid,uuid,text,text)
  from public,anon,authenticated;

create function kw_community.resolve_new_extraction_candidate() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform kw_community.create_entity_resolution(new.id);
  return new;
end $$;
revoke all on function kw_community.resolve_new_extraction_candidate()
  from public,anon,authenticated;
create trigger resolve_community_entity after insert on kw_community.extraction_candidates
  for each row execute function kw_community.resolve_new_extraction_candidate();

alter function public.cribwise_community_read(jsonb) rename to cribwise_community_read_v19;
alter function public.cribwise_community_read_v19(jsonb) set schema kw_community;

create or replace function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare who uuid := kw_community.viewer(); eid uuid; result jsonb;
begin
  if p_query->>'tab'='EntityResolution' then
    if who is null or not exists(select from kw_community.members where account=who and moderator)
      then raise exception 'Unavailable'; end if;
    eid:= (p_query->>'candidateId')::uuid;
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'jobId',j.id,'candidateId',j.candidate_id,'status',j.status,
      'propertyId',j.resolved_property_id,'level',j.resolved_level,
      'priority',j.match_priority,'confidence',j.confidence,
      'requiresConfirmation',j.requires_confirmation,'evidence',j.evidence,
      'candidates',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',c.id,'propertyId',c.property_id,'level',c.level,'evidence',c.evidence,
        'confidence',c.confidence,'priority',c.priority,'decision',c.decision)
        order by c.confidence desc,c.priority,c.id),'[]')
        from kw_community.entity_resolution_candidates c where c.job_id=j.id))
      order by j.updated_at desc,j.id desc),'[]')
      from kw_community.entity_resolution_jobs j
      where eid is null or j.candidate_id=eid);
  end if;
  result:=kw_community.cribwise_community_read_v19(p_query);
  return result;
end $$;

alter function public.cribwise_community_write(jsonb) rename to cribwise_community_write_v19;
alter function public.cribwise_community_write_v19(jsonb) set schema kw_community;

create or replace function public.cribwise_community_write(p_action jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare eid uuid;
begin
  if p_action->>'op'='resolve_entity' then
    eid:=kw_community.confirm_entity_resolution(
      (p_action->>'jobId')::uuid,(p_action->>'propertyId')::uuid,
      p_action->>'level',p_action->>'reason');
    return eid;
  end if;
  eid:=kw_community.cribwise_community_write_v19(p_action);
  if p_action->>'op' in ('create','edit','publish','structure','retag','approve','permission',
    'withdraw_permission','delete_permission','moderate','delete','hide','restore','remove') then
    insert into kw_community.entity_resolution_jobs(candidate_id,source_revision)
      select c.id,c.source_revision from kw_community.extraction_candidates c
      where c.entry_id=eid
      on conflict(candidate_id) do update set updated_at=clock_timestamp();
  end if;
  return eid;
end $$;

revoke all on function public.cribwise_community_read(jsonb),public.cribwise_community_write(jsonb)
  from public,anon,authenticated;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;
grant execute on function public.cribwise_community_write(jsonb) to authenticated;
commit;
