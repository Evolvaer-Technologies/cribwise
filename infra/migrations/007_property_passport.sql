begin;
-- This schema is not exposed through PostgREST. Only the bounded helper is executable.
create schema cribwise_passport;
revoke all on schema cribwise_passport from public;
grant usage on schema cribwise_passport to anon, authenticated;

create table private.cribwise_passport_releases (
  id uuid primary key default gen_random_uuid(),
  evidence_id uuid, revision integer, insight_id uuid unique
    references public.cribwise_derived_intelligence(id) on delete cascade,
  approved_at timestamptz not null default now(),
  unique(evidence_id,revision),
  foreign key(evidence_id,revision) references public.cribwise_evidence_records(id,revision) on delete cascade,
  check ((evidence_id is null)=(revision is null) and (evidence_id is null)<>(insight_id is null))
);
create table private.cribwise_property_corrections (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.cribwise_properties(id) on delete cascade,
  submitted_by uuid not null references auth.users(id) on delete cascade,
  attribute text not null, note text not null check (length(trim(note)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index cribwise_corrections_by_property on private.cribwise_property_corrections(property_id,created_at);
create index cribwise_corrections_by_user on private.cribwise_property_corrections(submitted_by);
create table private.cribwise_passport_limits (
  principal uuid references auth.users(id) on delete cascade,
  submitting boolean not null, minute timestamptz not null, requests integer not null,
  unique nulls not distinct (principal,submitting)
);
alter table private.cribwise_passport_limits enable row level security;
alter table private.cribwise_passport_releases enable row level security;
alter table private.cribwise_property_corrections enable row level security;
revoke all on private.cribwise_passport_limits,private.cribwise_passport_releases,
 private.cribwise_property_corrections from public,anon,authenticated,service_role;
create index cribwise_passport_history on public.cribwise_evidence_records(property_id,(coalesce(observed_at,retrieved_at)) desc,retrieved_at desc,id,revision desc);
create index cribwise_passport_offer_page on public.cribwise_rental_offers(property_id,id);
create index cribwise_passport_current_insights on public.cribwise_derived_intelligence(property_id,generated_at desc,id)
 where invalidated_at is null;

create function cribwise_passport.read_detail(pid uuid, section text, skip_rows integer, page_size integer,
 field_name text, message text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  is_submission boolean := section='corrections';
  audience text;
  counter integer;
  receipt uuid;
  canonical uuid;
  facts jsonb := '[]';
  history jsonb := '[]';
  insights jsonb := '[]';
  fields constant text[] := array['rental_price','availability','epc','heating','insulation','council_tax',
    'utility_expenses','broadband','property_condition','maintenance','neighbourhood','bedrooms','bathrooms',
    'floor_area','identity','physical_type','occupancy','community'];
begin
  if section is null or section not in ('passport','overview','history','evidence','insights','identity','offers','corrections')
    or skip_rows is null or skip_rows not between 0 and 10000 or page_size is null or page_size not between 1 and 50
    then raise exception 'Invalid query'; end if;

  -- Recheck access independently, even if the helper is called without the invoker wrapper.
  select s.visibility into audience from public.cribwise_properties p
    join public.cribwise_property_scopes s on s.id=p.scope_id
    where p.id=pid and p.retired_at is null and exists(select from public.cribwise_property_features where enabled)
    and (s.visibility='public' or (s.visibility='private' and s.owner_id=uid) or
      (s.visibility='group_shared' and exists(select from public.cribwise_group_members m where m.group_id=s.group_id and m.user_id=uid)));
  if not found then return null; end if;
  if is_submission and (uid is null or field_name is null or not field_name=any(fields) or
    message is null or length(message)>1000 or message !~ '[^[:space:]]') then raise exception 'Invalid correction'; end if;

  insert into private.cribwise_passport_limits as l values(uid,is_submission,date_trunc('minute',clock_timestamp()),1)
    on conflict (principal,submitting) do update set minute=excluded.minute,
      requests=case when l.minute=excluded.minute then least(l.requests+1,301) else 1 end
    returning requests into counter;
  if counter>(case when is_submission then 5 when uid is null then 300 else 60 end)
    then return '{"limited":true}'; end if;
  if is_submission then
    insert into private.cribwise_property_corrections(property_id,submitted_by,attribute,note)
      values(pid,uid,field_name,message) returning id into receipt;
    return jsonb_build_object('submissionId',receipt,'status','pending');
  end if;

  select a.canonical_id into canonical from private.cribwise_property_aliases a
    join public.cribwise_properties p on p.id=a.canonical_id and p.scope_id=a.scope_id
    where a.alias_id=pid and p.retired_at is null;

  if section in ('passport','history','evidence') then
    -- A withdrawn revision suppresses the whole contribution. No original, URL, principal or arbitrary JSON.
    with candidates as not materialized (
      select e.id,e.revision,e.claim_key,e.normalised,e.valid_from,e.valid_until,e.observed_at,
        e.retrieved_at,e.verification,e.confidence,e.confidence_dimension,s.source_type,case when s.source_type='community' then 'community' else e.claim_key end as topic,
        exists(select from public.cribwise_evidence_records n where n.id=e.id and n.revision>e.revision)
        or exists(select from public.cribwise_evidence_links l where l.related_id=e.id and l.related_revision=e.revision
          and l.relation in ('corrects','supersedes')) as replaced
      from public.cribwise_evidence_records e join public.cribwise_evidence_sources s on s.id=e.source_id
      where e.property_id=pid and e.target_match='confirmed' and e.claim_key=any(fields)
        and e.retrieved_at<=now() and (e.valid_from is null or e.valid_from<=now())
        and (audience<>'public' or exists(select from private.cribwise_passport_releases r where r.evidence_id=e.id and r.revision=e.revision))
        and not exists(select from public.cribwise_evidence_records w where w.id=e.id and w.verification='withdrawn')
        and (section='evidence' or exists(select from public.cribwise_property_observations o
          where o.evidence_id=e.id and o.evidence_revision=e.revision))
    ), recent as (
      select id,revision,claim_key as attribute,observed_at as "observedAt",retrieved_at as "retrievedAt"
      from candidates where section='passport'
      order by coalesce(observed_at,retrieved_at) desc,id,revision desc limit 5
    ), ranked as (
      select distinct on (topic) * from candidates
        where section='passport' and not replaced and verification<>'superseded'
        order by topic,(valid_until is null or valid_until>now()) desc,
          coalesce(observed_at,retrieved_at) desc,retrieved_at desc,id,revision desc
    ), selected as (
      select * from ranked
      union all
      select * from candidates where section='history' or
        (section='evidence' and not replaced and verification<>'superseded')
    ), page as (
      select * from selected
        order by coalesce(observed_at,retrieved_at) desc,retrieved_at desc,id,revision desc
        offset (case when section='passport' then 0 else skip_rows end)
        limit (case when section='passport' then 18 else page_size+1 end)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'revision',revision,'attribute',claim_key,'source',source_type,'status',normalised->>'status',
      'effectiveFrom',valid_from,
      'value',case when normalised->>'status'='known' and jsonb_typeof(normalised->'value') in ('string','number','boolean')
        and length((normalised->'value')::text)<=1024 then normalised->'value'
        when normalised->>'status'='known' and jsonb_typeof(normalised->'value')='object'
        and (not (normalised->'value' ? 'minorUnits') or jsonb_typeof(normalised->'value'->'minorUnits')='number')
        and (not (normalised->'value' ? 'amount') or jsonb_typeof(normalised->'value'->'amount')='number')
        and (not (normalised->'value' ? 'currency') or (normalised->'value'->>'currency') ~ '^[A-Z]{3}$')
        and (not (normalised->'value' ? 'unit') or (normalised->'value'->>'unit') in ('m','km','ft','m2','ft2','minutes','count','percent','dB','kWh'))
        then jsonb_strip_nulls(jsonb_build_object('currency',normalised->'value'->>'currency',
          'minorUnits',normalised->'value'->'minorUnits','amount',normalised->'value'->'amount','unit',normalised->'value'->>'unit')) end,
      'observedAt',observed_at,'retrievedAt',retrieved_at,'expiresAt',valid_until,
      'verification',case when replaced then 'superseded' else verification end,
      'freshness',case when valid_until is null then 'unknown' when valid_until<=now() then 'stale' else 'current' end,
      'confidence',confidence,'dimension',confidence_dimension)), '[]'),
      (select coalesce(jsonb_agg(to_jsonb(recent)),'[]') from recent) into facts,history from page;
  end if;

  if section in ('insights','passport') then
    select coalesce(jsonb_agg(to_jsonb(i)),'[]') into insights from (
      select d.id,d.kind,left(d.summary,1000) as summary,d.generated_at as "generatedAt",
        d.derivation_version as version,d.confidence,support.refs as evidence
      from public.cribwise_derived_intelligence d cross join lateral (
        select jsonb_agg(jsonb_build_object('id',e.id,'revision',e.revision) order by e.id) refs,
          bool_and(e.property_id=pid and e.claim_key=any(fields) and e.target_match='confirmed' and e.verification not in ('withdrawn','superseded','disputed')
            and e.retrieved_at<=now() and (e.valid_from is null or (e.valid_from<=now() and e.valid_until>now()))
            and not exists(select from public.cribwise_evidence_records n where n.id=e.id and (n.revision>e.revision or n.verification='withdrawn'))
            and not exists(select from public.cribwise_evidence_links l where l.related_id=e.id and l.related_revision=e.revision and l.relation in ('corrects','supersedes'))
            and (audience<>'public' or exists(select from private.cribwise_passport_releases r where r.evidence_id=e.id and r.revision=e.revision))) as safe
        from (select evidence_id,evidence_revision from public.cribwise_insight_evidence where insight_id=d.id limit 51) ie join public.cribwise_evidence_records e
          on e.id=ie.evidence_id and e.revision=ie.evidence_revision having count(*)<=50
      ) support
      where d.property_id=pid and d.invalidated_at is null and d.generated_at<=now() and support.safe
        and (audience<>'public' or exists(select from private.cribwise_passport_releases r where r.insight_id=d.id))
      order by d.generated_at desc,d.id offset skip_rows limit page_size+1
    ) i;
  end if;
  return jsonb_build_object('canonicalId',coalesce(canonical,pid),'facts',facts,'history',history,'insights',insights);
end;
$$;
revoke all on function cribwise_passport.read_detail from public,anon,authenticated,service_role;
grant execute on function cribwise_passport.read_detail to anon,authenticated;

grant select(source,valid_until) on public.cribwise_rental_offers to anon,authenticated;

-- Caller RLS applies to entity and offer selection, including publication and feature gates.
create function public.cribwise_passport(p_id uuid,p_section text,p_offset integer,p_limit integer,p_field text,p_note text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  entity jsonb;
  detail jsonb;
  offers jsonb := '[]';
begin
  select jsonb_build_object('id',id,'level',level,'physicalType',physical_type,'occupancy',occupancy,
    'source','canonical_record','verification','unverified','freshness','unknown','confidence',null)
    into entity from public.cribwise_properties where id=p_id;
  if not found then return null; end if;
  detail:=cribwise_passport.read_detail(p_id,p_section,p_offset,p_limit,p_field,p_note);
  if detail is null or detail ? 'limited' or p_section='corrections' then return detail; end if;
  if p_section in ('passport','offers') then
    select coalesce(jsonb_agg(to_jsonb(o)),'[]') into offers from (
      select id,source,case when valid_until is null then 'unknown' else 'current' end as freshness,
        'unverified'::text as verification,null::numeric as confidence,valid_until as "expiresAt",offer_type as "offerType",price_status as "priceStatus",amount_minor as "minorUnits",currency,period,basis,bills
      from public.cribwise_rental_offers where property_id=p_id order by id offset p_offset limit p_limit+1
    ) o;
  end if;
  return detail||jsonb_build_object('identity',entity,'offers',offers);
end;
$$;
revoke all on function public.cribwise_passport from public,anon,authenticated,service_role;
grant execute on function public.cribwise_passport to anon,authenticated;
commit;
