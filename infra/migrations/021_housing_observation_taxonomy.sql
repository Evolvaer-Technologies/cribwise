begin;

-- KW-903: versioned, canonical housing observation taxonomy.
create table kw_community.taxonomy_versions (
  version text primary key check(version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  status text not null default 'draft'
    check(status in ('draft','active','superseded','withdrawn')),
  effective_at timestamptz,
  supersedes text references kw_community.taxonomy_versions(version),
  migration_strategy text not null check(length(btrim(migration_strategy)) between 1 and 600),
  created_at timestamptz not null default clock_timestamp(),
  check(status<>'active' or effective_at is not null)
);

create table kw_community.taxonomy_attributes (
  taxonomy_version text not null references kw_community.taxonomy_versions(version) on delete cascade,
  attribute_id text not null check(attribute_id ~ '^[a-z][a-z0-9_]{1,99}$'),
  domain text not null check(domain in (
    'energy','utilities','financial_expenses','property_condition','thermal_comfort',
    'connectivity','transport','parking','tenancy','accessibility',
    'neighbourhood_facilities','listing_accuracy','unclassified')),
  label text not null check(length(btrim(label)) between 1 and 120),
  value_type text not null check(value_type in (
    'boolean','number','money','text','enum','date','range','unknown')),
  valid_units jsonb not null default '[]',
  required_context jsonb not null default '[]',
  geographic_scope text not null default 'property'
    check(geographic_scope in ('property','building','dwelling','room','locality','region','country','unknown')),
  freshness_days integer check(freshness_days is null or freshness_days between 1 and 36500),
  sensitivity text not null check(sensitivity in ('low','standard','personal','sensitive')),
  measured_or_subjective text not null
    check(measured_or_subjective in ('measured','subjective','mixed','unknown')),
  aliases jsonb not null default '[]',
  primary key(taxonomy_version,attribute_id),
  check(jsonb_typeof(valid_units)='array'),
  check(jsonb_typeof(required_context)='array'),
  check(jsonb_typeof(aliases)='array')
);
create table kw_community.taxonomy_aliases (
  taxonomy_version text not null,
  attribute_id text not null,
  alias text not null check(length(btrim(alias)) between 1 and 200),
  normalized text not null check(length(btrim(normalized)) between 1 and 200),
  locale text not null default 'en-GB',
  primary key(taxonomy_version,attribute_id,alias),
  foreign key(taxonomy_version,attribute_id)
    references kw_community.taxonomy_attributes(taxonomy_version,attribute_id) on delete cascade
);
create table kw_community.taxonomy_classifications (
  candidate_id uuid not null references kw_community.extraction_candidates on delete cascade,
  taxonomy_version text not null,
  attribute_id text,
  status text not null default 'unclassified'
    check(status in ('classified','subjective','unknown','unclassified','ambiguous','withdrawn')),
  confidence integer not null check(confidence between 0 and 100),
  evidence jsonb not null default '[]',
  classified_at timestamptz not null default clock_timestamp(),
  primary key(candidate_id,taxonomy_version),
  foreign key(taxonomy_version,attribute_id)
    references kw_community.taxonomy_attributes(taxonomy_version,attribute_id) on delete cascade,
  check(attribute_id is null or status in ('classified','subjective')),
  check(jsonb_typeof(evidence)='array')
);
create index taxonomy_alias_lookup
  on kw_community.taxonomy_aliases(taxonomy_version,normalized);
create index taxonomy_candidate_status
  on kw_community.taxonomy_classifications(taxonomy_version,status,classified_at desc);
revoke all on kw_community.taxonomy_versions,kw_community.taxonomy_attributes,
  kw_community.taxonomy_aliases,kw_community.taxonomy_classifications
  from public,anon,authenticated;
alter table kw_community.taxonomy_versions enable row level security;
alter table kw_community.taxonomy_attributes enable row level security;
alter table kw_community.taxonomy_aliases enable row level security;
alter table kw_community.taxonomy_classifications enable row level security;

insert into kw_community.taxonomy_versions(
  version,status,effective_at,migration_strategy)
values(
  'kw903.1','active',clock_timestamp(),
  'Map aliases to canonical attribute IDs. Re-run unclassified and ambiguous candidates; never force subjective or unknown values.'
);

insert into kw_community.taxonomy_attributes(
  taxonomy_version,attribute_id,domain,label,value_type,valid_units,required_context,
  geographic_scope,freshness_days,sensitivity,measured_or_subjective,aliases)
values
('kw903.1','epc_rating','energy','Energy rating','enum',
 '["rating"]','["property"]','building',3650,'standard','measured','["epc","energy rating","energy performance"]'),
('kw903.1','heating_cost','energy','Heating cost','money',
 '["GBP/week","GBP/month","GBP/year"]','["billing_period","household_size","payment_status"]','dwelling',365,'personal','mixed','["heating bill","gas heating cost","boiler cost"]'),
('kw903.1','electricity_cost','utilities','Electricity cost','money',
 '["GBP/week","GBP/month","GBP/year"]','["billing_period","household_size","payment_status"]','dwelling',365,'personal','measured','["electric bill","power cost","energy bill"]'),
('kw903.1','water_cost','utilities','Water cost','money',
 '["GBP/week","GBP/month","GBP/year"]','["billing_period","household_size","payment_status"]','dwelling',365,'personal','measured','["water bill","sewerage cost"]'),
('kw903.1','rent','financial_expenses','Rent','money',
 '["GBP/week","GBP/month","GBP/year","GBP/contract"]','["period","basis","bills_status"]','dwelling',183,'personal','measured','["monthly rent","weekly rent","housing cost"]'),
('kw903.1','deposit','financial_expenses','Deposit','money',
 '["GBP"]','["refundable","payment_status"]','dwelling',183,'personal','measured','["holding deposit","security deposit"]'),
('kw903.1','property_condition','property_condition','Property condition','text',
 '[]','["observation_date","source_relationship"]','building',365,'standard','mixed','["condition","damp","mould","damage","repairs"]'),
('kw903.1','thermal_comfort','thermal_comfort','Thermal comfort','text',
 '["percent"]','["season","period","source_relationship"]','dwelling',365,'standard','subjective','["cold","draught","warm","too hot","too cold"]'),
('kw903.1','broadband_speed','connectivity','Broadband speed','number',
 '["Mbps","Gbps"]','["provider","measurement_method","period"]','dwelling',180,'standard','measured','["internet speed","fibre speed","download speed"]'),
('kw903.1','commute','transport','Commute','range',
 '["minutes","km","miles"]','["origin","destination","mode","period"]','locality',365,'personal','mixed','["journey time","travel time","commute"]'),
('kw903.1','parking','parking','Parking','text',
 '["permit","count","GBP/month","GBP/year"]','["parking_type","availability","payment_status"]','building',365,'standard','mixed','["car parking","parking bay","permit"]'),
('kw903.1','tenancy_terms','tenancy','Tenancy terms','text',
 '[]','["contract_type","period","source_relationship"]','dwelling',365,'personal','mixed','["lease","tenancy","contract"]'),
('kw903.1','accessibility','accessibility','Accessibility','text',
 '[]','["access_feature","level","source_relationship"]','building',365,'sensitive','mixed','["step free","lift","wheelchair","accessible"]'),
('kw903.1','neighbourhood_facilities','neighbourhood_facilities','Neighbourhood facilities','text',
 '[]','["facility_type","distance","source_relationship"]','locality',730,'standard','subjective','["shops","schools","playground","transport"]'),
('kw903.1','listing_accuracy','listing_accuracy','Listing accuracy','text',
 '[]','["listing_reference","discrepancy","source_relationship"]','dwelling',365,'standard','mixed','["listing mismatch","advertisement wrong","photo mismatch"]');

insert into kw_community.taxonomy_aliases(taxonomy_version,attribute_id,alias,normalized)
select taxonomy_version,attribute_id,
  alias,regexp_replace(lower(trim(alias)),'[^a-z0-9]+',' ','g')
from kw_community.taxonomy_attributes,
lateral jsonb_array_elements_text(aliases) alias
where taxonomy_version='kw903.1';

create function kw_community.normalise_taxonomy_text(p_text text)
returns text language sql immutable set search_path='' as $$
  select regexp_replace(lower(regexp_replace(trim(coalesce(p_text,'')),'[^a-z0-9]+',' ','g')),' +',' ','g');
$$;
revoke all on function kw_community.normalise_taxonomy_text(text) from public,anon,authenticated;

create function kw_community.classify_extraction_candidate(p_candidate uuid)
returns text language plpgsql security definer set search_path='' as $$
declare
  candidate kw_community.extraction_candidates;
  active text;
  attribute text;
  matched integer;
  status text;
  confidence integer;
begin
  select * into candidate from kw_community.extraction_candidates where id=p_candidate;
  if not found then return 'unclassified'; end if;
  select version into active from kw_community.taxonomy_versions
    where status='active' order by effective_at desc limit 1;
  if active is null then return 'unclassified'; end if;
  if candidate.attribute is null or btrim(candidate.attribute)=''
    then status:='unknown'; attribute:=null; confidence:=0;
  else
    select a.attribute_id into attribute
      from kw_community.taxonomy_aliases x
      join kw_community.taxonomy_attributes a
        on a.taxonomy_version=x.taxonomy_version and a.attribute_id=x.attribute_id
      where x.taxonomy_version=active
        and (x.normalized=kw_community.normalise_taxonomy_text(candidate.attribute)
          or kw_community.normalise_taxonomy_text(candidate.attribute) like '%'||x.normalized||'%')
      order by length(x.normalized) desc limit 1;
    select count(*) into matched
      from kw_community.taxonomy_aliases x
      where x.taxonomy_version=active
        and (x.normalized=kw_community.normalise_taxonomy_text(candidate.attribute)
          or kw_community.normalise_taxonomy_text(candidate.attribute) like '%'||x.normalized||'%');
    if attribute is null then
      status:='unclassified'; confidence:=0;
    elsif matched>1 then
      status:='ambiguous'; attribute:=null; confidence:=20;
    elsif candidate.statement_type='subjective' then
      status:='subjective'; confidence:=65;
    elsif candidate.statement_type='uncertain' or candidate.statement_type='conflicting'
      then status:='unclassified'; attribute:=null; confidence:=20;
    else
      status:='classified'; confidence:=case when candidate.value is null then 45 else 80 end;
    end if;
  end if;
  insert into kw_community.taxonomy_classifications(
    candidate_id,taxonomy_version,attribute_id,status,confidence,evidence)
    values(p_candidate,active,attribute,status,confidence,
      jsonb_build_array(jsonb_build_object(
        'method','terminology_alias','sourceAttribute',candidate.attribute,
        'statementType',candidate.statement_type,'uncertainty',candidate.uncertainty)))
    on conflict(candidate_id,taxonomy_version) do update set
      attribute_id=excluded.attribute_id,status=excluded.status,confidence=excluded.confidence,
      evidence=excluded.evidence,classified_at=clock_timestamp();
  return status;
end $$;
revoke all on function kw_community.classify_extraction_candidate(uuid) from public,anon,authenticated;

create function kw_community.automigrate_taxonomy(p_from text,p_to text)
returns integer language plpgsql security definer set search_path='' as $$
declare count integer:=0;
begin
  if p_from=p_to or not exists(select from kw_community.taxonomy_versions where version=p_from)
    or not exists(select from kw_community.taxonomy_versions where version=p_to)
    then raise exception 'Invalid taxonomy migration'; end if;
  update kw_community.taxonomy_versions set status='superseded'
    where version=p_from;
  update kw_community.taxonomy_versions set status='active',effective_at=clock_timestamp(),
    supersedes=p_from,migration_strategy='Automated alias remapping; ambiguous and unknown rows stay unclassified.'
    where version=p_to;
  update kw_community.taxonomy_classifications c set
    status='unclassified',attribute_id=null,confidence=0,
    evidence=c.evidence||jsonb_build_array(jsonb_build_object('migrationFrom',p_from,'migrationTo',p_to))
    where c.taxonomy_version=p_from
    returning 1 into count;
  get diagnostics count=row_count;
  return count;
end $$;
revoke all on function kw_community.automigrate_taxonomy(text,text) from public,anon,authenticated;

create function kw_community.classify_extraction_candidate_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform kw_community.classify_extraction_candidate(new.id);
  return new;
end $$;
revoke all on function kw_community.classify_extraction_candidate_trigger()
  from public,anon,authenticated;

create trigger classify_community_taxonomy after insert on kw_community.extraction_candidates
  for each row execute function kw_community.classify_extraction_candidate_trigger();

commit;
