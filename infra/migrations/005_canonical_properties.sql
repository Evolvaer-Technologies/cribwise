-- KW-304. No catalogue, library or group snapshot backfill.
begin;

create table public.cribwise_property_features (
  feature text primary key check (feature = 'canonical_properties'),
  enabled boolean not null default false,
  created_at timestamptz not null default now()
);
insert into public.cribwise_property_features(feature) values ('canonical_properties');

-- An opaque partition for every graph. Principals are never client-selectable.
create table public.cribwise_property_scopes (
  id uuid primary key default gen_random_uuid(),
  visibility text not null check (visibility in ('public','private','group_shared','restricted')),
  owner_id uuid references auth.users(id) on delete cascade,
  group_id uuid references public.cribwise_groups(id) on delete cascade,
  policy_id uuid,
  created_at timestamptz not null default now(),
  check ((visibility = 'private') = (owner_id is not null)),
  check ((visibility = 'group_shared') = (group_id is not null)),
  check ((visibility = 'restricted') = (policy_id is not null)),
  unique (id, visibility)
);
create index cribwise_property_scope_owner on public.cribwise_property_scopes(owner_id) where owner_id is not null;
create index cribwise_property_scope_group on public.cribwise_property_scopes(group_id) where group_id is not null;

-- PropertyUnit is a dwelling or room row. Each edge must point to a strictly higher level.
create table public.cribwise_properties (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.cribwise_property_scopes(id) on delete cascade,
  level text not null check (level in ('building','dwelling','room')),
  parent_id uuid,
  parent_level text,
  physical_type text not null default 'unknown' check (physical_type in
    ('detached_house','semi_detached_house','terraced_house','flat','apartment','studio','bungalow',
     'apartment_building','purpose_built_student_accommodation','room','other','unknown')),
  occupancy text not null default 'unknown' check (occupancy in
    ('single_household','shared_house','shared_flat','shared_room','communal','other','unknown')),
  hmo boolean,
  created_at timestamptz not null default now(),
  retired_at timestamptz check (retired_at >= created_at),
  unique (scope_id,id),
  unique (scope_id,id,level),
  check ((level = 'room') = (physical_type = 'room')),
  check (level = 'building' or physical_type not in ('apartment_building','purpose_built_student_accommodation')),
  check ((level = 'building') = (parent_id is null)),
  check ((parent_id is null) = (parent_level is null)),
  check (parent_level = 'building' or (level = 'room' and parent_level = 'dwelling')),
  foreign key (scope_id,parent_id,parent_level)
    references public.cribwise_properties(scope_id,id,level) on delete cascade
);
create index cribwise_property_children on public.cribwise_properties(scope_id,parent_id);

create table public.cribwise_property_addresses (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null,
  property_id uuid not null,
  precision text not null default 'unknown' check (precision in
    ('unknown','country','region','locality','postcode','street','building','unit')),
  country text, region text, locality text, postcode text, street text,
  building_name text, building_number text, building_identifier text, unit_identifier text,
  latitude numeric check (latitude between -90 and 90),
  longitude numeric check (longitude between -180 and 180),
  accuracy_metres numeric check (accuracy_metres >= 0 and accuracy_metres < 'Infinity'::numeric),
  created_at timestamptz not null default now(),
  valid_until timestamptz check (valid_until > created_at),
  check ((latitude is null) = (longitude is null)),
  check (accuracy_metres is null or latitude is not null),
  check (precision = 'unknown' or nullif(trim(case precision
    when 'country' then country when 'region' then region when 'locality' then locality
    when 'postcode' then postcode when 'street' then street when 'unit' then unit_identifier
    when 'building' then concat(building_name, building_number, building_identifier) end),'') is not null),
  foreign key (scope_id,property_id) references public.cribwise_properties(scope_id,id) on delete cascade
);
create index cribwise_address_history on public.cribwise_property_addresses(property_id,created_at desc);
create index cribwise_address_lookup on public.cribwise_property_addresses(scope_id,country,postcode,building_identifier,unit_identifier);

create table public.cribwise_property_identifiers (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null,
  property_id uuid not null,
  kind text not null check (kind in ('building','unit','registry','provider','other')),
  namespace text not null check (length(trim(namespace)) > 0),
  value text not null check (length(trim(value)) > 0),
  created_at timestamptz not null default now(),
  retired_at timestamptz check (retired_at >= created_at),
  foreign key (scope_id,property_id) references public.cribwise_properties(scope_id,id) on delete cascade
);
-- Unit labels and provider references may recur. Only authoritative registry IDs are exclusive.
create unique index cribwise_registry_active on public.cribwise_property_identifiers(scope_id,namespace,value)
  where kind = 'registry' and retired_at is null;
create unique index cribwise_identifier_active on public.cribwise_property_identifiers(property_id,kind,namespace,value)
  where retired_at is null;
create index cribwise_identity_lookup on public.cribwise_property_identifiers(scope_id,namespace,value);

create table public.cribwise_rental_offers (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null,
  visibility text not null,
  property_id uuid not null,
  listing_id uuid references public.cribwise_listings(id) on delete set null,
  offer_type text not null default 'unknown' check (offer_type in
    ('whole_property','whole_unit','private_room','shared_room','other','unknown')),
  price_status text not null default 'unknown' check (price_status in ('known','unknown','unavailable','not_applicable')),
  amount_minor bigint check (amount_minor between 0 and 9007199254740991),
  currency text check (currency ~ '^[A-Z]{3}$'),
  period text check (period in ('week','month','year','contract')),
  basis text not null default 'unknown' check (basis in ('person','room','property','unknown')),
  source text not null check (source in ('advertised','estimated','user_reported','confirmed')),
  bills text not null default 'unknown' check (bills in
    ('included','excluded','partial','capped','unconfirmed','unknown','unavailable','not_applicable')),
  bills_cap_minor bigint check (bills_cap_minor between 0 and 9007199254740991),
  bills_cap_period text check (bills_cap_period in ('week','month','year','contract')),
  renewal_period text check (renewal_period in ('week','month','year')),
  tenancy_kind text check (tenancy_kind in ('fixed','periodic')),
  starts_on date, ends_exclusive date,
  created_at timestamptz not null default now(),
  valid_until timestamptz check (valid_until > created_at),
  check ((price_status = 'known') = (amount_minor is not null)),
  check (amount_minor is null or (currency is not null and period is not null)),
  check (bills_cap_minor is null or (currency is not null and bills_cap_period is not null)),
  check (bills_cap_period is null or bills = 'capped'),
  check (renewal_period is null or tenancy_kind is not distinct from 'periodic'),
  check (ends_exclusive is null or (starts_on is not null and starts_on < ends_exclusive)),
  check (visibility <> 'public' or source = 'advertised'),
  foreign key (scope_id,visibility) references public.cribwise_property_scopes(id,visibility) on delete cascade,
  foreign key (scope_id,property_id) references public.cribwise_properties(scope_id,id) on delete cascade
);
create index cribwise_offer_history on public.cribwise_rental_offers(property_id,created_at desc);
create index cribwise_offer_listing on public.cribwise_rental_offers(listing_id) where listing_id is not null;

create table public.cribwise_evidence_sources (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null,
  visibility text not null,
  source_type text not null check (source_type in ('official','listing','community','personal','other','calculation','ai')),
  source_reference text not null check (length(trim(source_reference)) > 0),
  origin text not null check (origin in
    ('user_private','user_shared','community_public','published_listing','official_source','derived_intelligence')),
  derivation_version text,
  created_at timestamptz not null default now(),
  unique(scope_id,id),
  check (origin <> 'user_private' or visibility = 'private'),
  check (origin <> 'user_shared' or visibility = 'group_shared'),
  check (source_type <> 'personal' or visibility = 'private'),
  check ((source_type in ('ai','calculation')) = (origin = 'derived_intelligence')),
  check (origin <> 'derived_intelligence' or nullif(trim(derivation_version),'') is not null),
  foreign key (scope_id,visibility) references public.cribwise_property_scopes(id,visibility) on delete cascade
);
create index cribwise_source_lookup on public.cribwise_evidence_sources(scope_id,source_type,source_reference);

-- Every downstream reference pins an exact revision in the same partition.
create table public.cribwise_evidence_records (
  id uuid not null default gen_random_uuid(),
  revision integer not null default 1 check (revision > 0),
  previous_revision integer,
  scope_id uuid not null,
  property_id uuid not null,
  source_id uuid not null,
  claim_key text not null check (length(trim(claim_key)) > 0),
  original jsonb not null,
  normalised jsonb not null check (jsonb_typeof(normalised) = 'object'
    and normalised ? 'status' and coalesce(normalised->>'status','') in ('known','unknown','unavailable','not_applicable')
    and ((normalised->>'status' = 'known') = (normalised ? 'value'))
    and (not (normalised ? 'value') or normalised->'value' <> 'null'::jsonb)),
  observed_at timestamptz,
  observation_status text not null default 'unknown' check (observation_status in ('known','unknown','unavailable','not_applicable')),
  retrieved_at timestamptz not null,
  valid_from timestamptz, valid_until timestamptz,
  target_match text not null default 'unconfirmed' check (target_match in ('confirmed','unconfirmed','rejected')),
  verification text not null default 'unverified' check (verification in
    ('unverified','corroborated','independently_verified','disputed','superseded','withdrawn')),
  confidence numeric check (confidence between 0 and 1),
  confidence_dimension text check (confidence_dimension in ('extraction','matching','claim','calculation','prediction')),
  confidence_method text,
  processing_version text not null check (length(trim(processing_version)) > 0),
  created_at timestamptz not null default now(),
  primary key(id,revision),
  unique(scope_id,id,revision),
  unique(scope_id,property_id,id,revision),
  -- A later revision must follow the same entity and scope, without gaps.
  check (previous_revision is not distinct from nullif(revision - 1,0)),
  foreign key(scope_id,property_id,id,previous_revision)
    references public.cribwise_evidence_records(scope_id,property_id,id,revision) on delete cascade,
  check ((observation_status = 'known') = (observed_at is not null)),
  check (observed_at <= retrieved_at),
  check ((valid_from is null) = (valid_until is null) and (valid_from is null or valid_until > valid_from)),
  check (confidence is null or (confidence_dimension is not null and nullif(trim(confidence_method),'') is not null)),
  foreign key (scope_id,property_id) references public.cribwise_properties(scope_id,id) on delete cascade,
  foreign key (scope_id,source_id) references public.cribwise_evidence_sources(scope_id,id) on delete cascade
);
create index cribwise_claim_history on public.cribwise_evidence_records(property_id,claim_key,retrieved_at desc);
create index cribwise_source_history on public.cribwise_evidence_records(source_id,retrieved_at desc);
create index cribwise_expiring_evidence on public.cribwise_evidence_records(valid_until) where valid_until is not null;

create table public.cribwise_evidence_links (
  scope_id uuid not null,
  record_id uuid not null, revision integer not null,
  relation text not null check (relation in ('supports','corrects','supersedes','conflicts_with')),
  related_id uuid not null, related_revision integer not null,
  created_at timestamptz not null default now(),
  primary key(record_id,revision,relation,related_id,related_revision),
  check (record_id <> related_id or (relation in ('corrects','supersedes') and related_revision < revision)),
  foreign key(scope_id,record_id,revision) references public.cribwise_evidence_records(scope_id,id,revision) on delete cascade,
  foreign key(scope_id,related_id,related_revision) references public.cribwise_evidence_records(scope_id,id,revision) on delete cascade
);
create index cribwise_evidence_reverse on public.cribwise_evidence_links(related_id,related_revision);

create table public.cribwise_property_observations (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null, property_id uuid not null,
  attribute_key text not null check (length(trim(attribute_key)) > 0),
  observed_at timestamptz,
  evidence_id uuid not null, evidence_revision integer not null,
  created_at timestamptz not null default now(),
  foreign key(scope_id,property_id,evidence_id,evidence_revision)
    references public.cribwise_evidence_records(scope_id,property_id,id,revision) on delete cascade
);
create index cribwise_observation_history on public.cribwise_property_observations(property_id,attribute_key,observed_at desc);
create index cribwise_observation_source on public.cribwise_property_observations(evidence_id,evidence_revision);

create table public.cribwise_property_match_decisions (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null,
  subject_id uuid not null, candidate_id uuid not null,
  level text not null,
  decision text not null check (decision in ('pending','accepted','rejected','inconclusive')),
  reason text not null check (length(trim(reason)) > 0),
  confidence numeric check (confidence between 0 and 1),
  evidence_id uuid not null, evidence_revision integer not null,
  created_at timestamptz not null default now(),
  check (subject_id <> candidate_id),
  foreign key(scope_id,subject_id,level) references public.cribwise_properties(scope_id,id,level) on delete cascade,
  foreign key(scope_id,candidate_id,level) references public.cribwise_properties(scope_id,id,level) on delete cascade,
  foreign key(scope_id,evidence_id,evidence_revision)
    references public.cribwise_evidence_records(scope_id,id,revision) on delete cascade
);
create index cribwise_match_history on public.cribwise_property_match_decisions(subject_id,candidate_id,created_at desc);
create index cribwise_match_candidate on public.cribwise_property_match_decisions(candidate_id);

create table public.cribwise_derived_intelligence (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null, property_id uuid not null,
  summary text not null check (length(trim(summary)) > 0),
  kind text not null check (kind in ('calculation','ai')),
  derivation_version text not null check (length(trim(derivation_version)) > 0),
  confidence numeric check (confidence between 0 and 1),
  generated_at timestamptz not null,
  invalidated_at timestamptz check (invalidated_at >= generated_at),
  created_at timestamptz not null default now(),
  primary_evidence_id uuid not null, primary_revision integer not null,
  unique(scope_id,id),
  foreign key(scope_id,property_id) references public.cribwise_properties(scope_id,id) on delete cascade
);
create index cribwise_property_insights on public.cribwise_derived_intelligence(property_id,generated_at desc);

create table public.cribwise_insight_evidence (
  scope_id uuid not null, insight_id uuid not null,
  evidence_id uuid not null, evidence_revision integer not null,
  created_at timestamptz not null default now(),
  primary key(insight_id,evidence_id,evidence_revision),
  unique(insight_id,evidence_id),
  foreign key(scope_id,insight_id) references public.cribwise_derived_intelligence(scope_id,id) on delete cascade,
  foreign key(scope_id,evidence_id,evidence_revision)
    references public.cribwise_evidence_records(scope_id,id,revision) on delete cascade
);
create index cribwise_insight_dependencies on public.cribwise_insight_evidence(evidence_id,evidence_revision);
-- Require at least one supporting link by commit, while permitting insight-first inserts.
alter table public.cribwise_derived_intelligence add constraint cribwise_primary_support
  foreign key(id,primary_evidence_id,primary_revision)
  references public.cribwise_insight_evidence(insight_id,evidence_id,evidence_revision)
  deferrable initially deferred;

-- Clear platform default grants, including TRUNCATE and REFERENCES. No client writes.
do $$
declare t text;
begin
  foreach t in array array[
    'cribwise_property_features','cribwise_property_scopes','cribwise_properties',
    'cribwise_property_addresses','cribwise_property_identifiers','cribwise_rental_offers',
    'cribwise_evidence_sources','cribwise_evidence_records','cribwise_evidence_links',
    'cribwise_property_observations','cribwise_property_match_decisions',
    'cribwise_derived_intelligence','cribwise_insight_evidence'
  ] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role',t);
  end loop;
end $$;

grant select(enabled) on public.cribwise_property_features to anon, authenticated;
create policy canonical_feature_enabled on public.cribwise_property_features
  for select to anon, authenticated using (enabled);

grant select(id,visibility) on public.cribwise_property_scopes to anon, authenticated;
create policy canonical_feature_gate on public.cribwise_property_scopes as restrictive
  for select to anon, authenticated using (exists(select enabled from public.cribwise_property_features where enabled));
create policy canonical_public_scope on public.cribwise_property_scopes
  for select to anon, authenticated using (visibility = 'public');
create policy canonical_personal_scope on public.cribwise_property_scopes
  for select to authenticated using (owner_id = (select auth.uid()));
create policy canonical_group_scope on public.cribwise_property_scopes
  for select to authenticated using (group_id in (select private.cribwise_member_group_ids()));

grant select(id,level,parent_id,physical_type,occupancy) on public.cribwise_properties to anon, authenticated;
create policy canonical_visible_entities on public.cribwise_properties
  for select to anon, authenticated using (
    retired_at is null and scope_id in (select id from public.cribwise_property_scopes)
  );

grant select(id,property_id,offer_type,price_status,amount_minor,currency,period,basis,bills)
  on public.cribwise_rental_offers to anon, authenticated;
create policy canonical_visible_offers on public.cribwise_rental_offers
  for select to anon, authenticated using (
    (valid_until is null or valid_until > now())
    and property_id in (select id from public.cribwise_properties)
    and (visibility <> 'public' or (
      listing_id in (select id from public.cribwise_listings where published)
      and listing_id not in ('10100000-0000-4000-8000-000000000001',
        '10100000-0000-4000-8000-000000000002','10100000-0000-4000-8000-000000000003')
    ))
  );
-- Remaining tables have no client grants or policies (processing only).
commit;
