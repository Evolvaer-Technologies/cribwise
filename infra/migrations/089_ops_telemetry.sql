begin;
-- Trusted probes and existing ai.usage logs are projected into typed counters only.
create table cribwise_admin.provider_samples(
 event_id uuid primary key, provider text not null check(provider ~ '^[A-Za-z0-9_.:-]{1,80}$'),
 sampled_at timestamptz not null, available boolean not null, schema_failed boolean not null,
 remaining bigint check(remaining>=0), quota bigint check(quota>=remaining and quota>=0),
 data_at timestamptz check(data_at<=sampled_at)
);
create index ops_probes on cribwise_admin.provider_samples(provider,sampled_at desc);
create table cribwise_admin.model_samples(
 event_id uuid primary key, model text not null check(model ~ '^[a-zA-Z0-9._:/-]{1,100}$'),
 sampled_at timestamptz not null,
 outcome text not null check(outcome in ('completed','failed','timeout','evaluation')),
 latency_ms integer check(latency_ms>=0),input_tokens integer check(input_tokens>=0),
 output_tokens integer check(output_tokens>=0),estimated_usd numeric(20,10) check(estimated_usd>=0 and estimated_usd<'Infinity'),
 suite text check(suite ~ '^[a-zA-Z0-9._-]{1,60}$'), score numeric check(score between 0 and 1),
 check(case when outcome='evaluation' then suite is not null and score is not null
   else latency_ms is not null and suite is null and score is null end)
);
create index ops_models on cribwise_admin.model_samples(sampled_at desc);
alter table cribwise_admin.provider_samples enable row level security;
alter table cribwise_admin.model_samples enable row level security;
revoke all on all tables in schema cribwise_admin from public,anon,authenticated,service_role;

-- Grant only schema USAGE and these two function signatures to a dedicated collector.
create function cribwise_admin.provider_sample(uuid,timestamptz,text,boolean,boolean,bigint,bigint,timestamptz)
returns void language sql security definer set search_path='' as $$
 insert into cribwise_admin.provider_samples(event_id,sampled_at,provider,available,schema_failed,remaining,quota,data_at)
 values($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing
$$;
create function cribwise_admin.model_sample(uuid,timestamptz,text,text,integer,integer,integer,numeric,text,numeric)
returns void language sql security definer set search_path='' as $$
 insert into cribwise_admin.model_samples(event_id,sampled_at,model,outcome,latency_ms,input_tokens,output_tokens,estimated_usd,suite,score)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing
$$;

create function cribwise_admin.telemetry(op text,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare result jsonb;
begin
 if op='providers' then
   with names as (
     select source as provider from cribwise_api.sources union select id from kw_transport.providers
     union select provider from cribwise_admin.provider_samples
   )
   select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
     select n.provider,probe.sampled_at,
       case when probe.sampled_at>=now()-interval '15 minutes' then probe.available end as available,
       coalesce(probe.data_at,(select max(observed_at) from cribwise_api.observations where source=n.provider)) as data_at,
       (select count(*) from cribwise_admin.provider_samples s where s.provider=n.provider
         and s.schema_failed and s.sampled_at between now()-interval '24 hours' and now()) as schema_failures_24h,
       probe.remaining,probe.quota,t.active as transport_enabled,t.licence as transport_licence,
       l.display,l.commercial_processing,l.redistribution,l.retention_seconds,l.valid_until,
       coalesce(l.reviewed_at<=now() and l.valid_until>now() and l.redistribution and l.commercial_processing
         and l.display and l.attribution is not null,false) as licensed_for_api
     from names n left join cribwise_api.sources l on l.source=n.provider
     left join kw_transport.providers t on t.id=n.provider
     left join lateral (select * from cribwise_admin.provider_samples s where s.provider=n.provider
       and sampled_at<=now() order by sampled_at desc limit 1) probe on true
     order by n.provider limit 25 offset (p->>'offset')::int) x;
 else
   select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
     select model,suite,count(*) as samples,max(sampled_at) as last_seen,
       count(*) filter(where outcome in ('failed','timeout')) as failures,
       percentile_disc(0.95) within group(order by latency_ms) as p95_ms,
       sum(input_tokens) as input_tokens,sum(output_tokens) as output_tokens,
       sum(estimated_usd) as estimated_usd,count(*) filter(where estimated_usd is null and suite is null) as unpriced,
       round(avg(score),4) as evaluation_mean
     from cribwise_admin.model_samples where sampled_at between now()-interval '7 days' and now()
     group by model,suite order by model,suite limit 25 offset (p->>'offset')::int) x;
 end if;
 return result;
end $$;
revoke all on all functions in schema cribwise_admin from public,anon,authenticated,service_role;
commit;
