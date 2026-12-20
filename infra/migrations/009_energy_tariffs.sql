-- Shared rates only. Never store customer identifiers, account terms or meter readings.
create table private.cribwise_energy_tariffs (
  series text not null check (length(series) between 1 and 1024),
  effective_from date not null,
  version bigint not null check (version > 0),
  recorded_at timestamptz not null default clock_timestamp(),
  observation jsonb not null check (jsonb_typeof(observation) = 'object'),
  primary key (series, effective_from, version),
  check (observation ?& array['version','effectiveFrom','endExclusive','source','evidence','unitPencePerKwh','standingPencePerDay']),
  check (observation->'version' = to_jsonb(version) and
         (observation->>'effectiveFrom')::date = effective_from and
         (observation->>'endExclusive')::date > effective_from)
);
alter table private.cribwise_energy_tariffs enable row level security;
revoke all on private.cribwise_energy_tariffs from public, anon, authenticated, service_role;
