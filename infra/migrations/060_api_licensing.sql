begin;
create schema cribwise_api;
revoke all on schema cribwise_api from public,anon,authenticated,service_role;

create table cribwise_api.sources(
  source text primary key,
  display boolean not null default false,
  commercial_processing boolean not null default false,
  redistribution boolean not null default false,
  attribution text check(length(btrim(attribution)) between 1 and 500),
  retention_seconds integer not null default 0 check(retention_seconds between 0 and 31536000),
  reviewed_at timestamptz,
  valid_until timestamptz
);
-- Operator review binds the licence to a specific published observation.
create table cribwise_api.observations(
  reference uuid primary key default gen_random_uuid(),
  listing_id uuid unique not null references public.cribwise_listings on delete cascade,
  source text not null references cribwise_api.sources,
  area text not null,
  weekly_minor integer not null check(weekly_minor>0),
  basis text not null check(basis in ('person','room','property')),
  observed_at timestamptz not null,
  valid_until timestamptz not null check(valid_until>observed_at)
);
alter table cribwise_api.sources enable row level security;
alter table cribwise_api.observations enable row level security;
revoke all on all tables in schema cribwise_api from public,anon,authenticated,service_role;

create function cribwise_api.projection(ref uuid, cursor_id uuid, page_size integer)
returns jsonb language sql volatile set search_path='' as $$
  select coalesce(jsonb_agg(row_data order by reference),'[]'::jsonb) from (
    select o.reference,jsonb_build_object('reference',o.reference,'area',o.area,
      'basis',o.basis,'weeklyMinor',o.weekly_minor,'evidence',jsonb_build_object(
        'source',s.source,'observedAt',o.observed_at,'validUntil',least(s.valid_until,o.valid_until),
        'attribution',s.attribution,'retentionSeconds',s.retention_seconds,
        'display',s.display,'commercialProcessing',s.commercial_processing,'redistribution',s.redistribution
      )) row_data
    from cribwise_api.observations o
    join public.cribwise_listings l on l.id=o.listing_id and l.published
      and l.source=o.source and l.area=o.area and l.rent*100=o.weekly_minor
    join cribwise_api.sources s on s.source=o.source
    where s.reviewed_at<=clock_timestamp() and s.valid_until>clock_timestamp()
      and s.display and s.commercial_processing and s.redistribution and s.attribution is not null
      and o.observed_at<=clock_timestamp() and o.valid_until>clock_timestamp()
      and (ref is null or o.reference=ref) and (cursor_id is null or o.reference>cursor_id)
    order by o.reference limit page_size+1
  ) approved
$$;
revoke all on function cribwise_api.projection(uuid,uuid,integer) from public;
commit;
