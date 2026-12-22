begin;
create schema cribwise_growth;
revoke all on schema cribwise_growth from public,anon,authenticated,service_role;
-- Explicit production gate. No seeds or default participants.
create table cribwise_growth.settings(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
create table cribwise_growth.participants(
 account uuid primary key references auth.users on delete cascade,
 subject uuid unique not null default gen_random_uuid(),
 consented timestamptz not null default clock_timestamp(),
 policy integer not null default 1 check(policy=1),
 experiments boolean not null default false,
 channel text not null check(channel in ('direct','search','community','other','referral'))
);
create table cribwise_growth.events(
 subject uuid references cribwise_growth.participants(subject) on delete cascade,
 event_id uuid, version integer not null check(version=1),
 name text not null check(name in ('view','save','compare','shortlisted','chosen','undecided','tool_opened')),
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(subject,event_id)
);
create index growth_activity on cribwise_growth.events(subject,recorded_at);
create table cribwise_growth.invites(
 code uuid primary key default gen_random_uuid(),
 issuer uuid unique not null references cribwise_growth.participants(subject) on delete cascade,
 expires timestamptz not null default clock_timestamp()+interval '14 days'
);
create table cribwise_growth.experiments(
 key text primary key check(key='calculator-copy-v1'),
 hypothesis text not null, primary_metric text not null check(primary_metric='tool_opened'),
 guardrail text not null check(guardrail='undecided'),
 starts timestamptz not null, ends timestamptz not null check(ends>starts and ends<=starts+interval '60 days'),
 rollout integer not null check(rollout between 0 and 100), active boolean not null default false
);
insert into cribwise_growth.experiments values('calculator-copy-v1',
 'A specific calculator link label increases calculator opens after comparison without increasing undecided responses.',
 'tool_opened','undecided',now(),now()+interval '28 days',0,false);
create table cribwise_growth.assignments(
 subject uuid references cribwise_growth.participants(subject) on delete cascade,
 experiment text references cribwise_growth.experiments,
 variant text not null check(variant in ('control','specific')),
 assigned_at timestamptz not null default clock_timestamp(), exposed_at timestamptz,
 primary key(subject,experiment)
);
create table cribwise_growth.live_prices(price uuid primary key references cribwise_commerce.prices on delete cascade);
create table cribwise_growth.feedback(
 account uuid references auth.users on delete cascade,
 listing uuid references public.cribwise_listings on delete cascade,
 context text check(context in ('comparison','intelligence')),
 rating text not null check(rating in ('useful','unclear','incorrect','outdated')),
 submitted_at timestamptz not null default clock_timestamp(),
 primary key(account,listing,context)
);
do $$ declare t text;
begin
 foreach t in array array['settings','participants','events','invites','experiments','assignments','live_prices','feedback']
 loop execute format('alter table cribwise_growth.%I enable row level security',t); end loop;
end $$;
revoke all on all tables in schema cribwise_growth from public,anon,authenticated,service_role;

-- Listing IDs prove eligibility only. They are never stored with analytics events.
create function cribwise_growth.validate_listings(ids jsonb,comparison boolean) returns void
language plpgsql set search_path='' as $$
declare n integer:=jsonb_array_length(ids);
begin
 if n is null or (comparison and n not between 2 and 6) or (not comparison and n<>1)
   or (select count(distinct l.id) from jsonb_array_elements_text(ids) i
       join public.cribwise_listings l on l.id=i.value::uuid where l.published
       and l.id::text not like '10100000-0000-4000-8000-00000000000_'
       and l.listing_url !~* '^https://[^/]*(example[.](org|com|net)|[.]invalid|localhost)([:/]|$)')<>n
   then raise exception 'Published listings required'; end if;
end $$;
revoke all on all functions in schema cribwise_growth from public,anon,authenticated,service_role;
commit;
