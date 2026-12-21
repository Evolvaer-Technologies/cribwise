begin;

alter table public.cribwise_housing_profiles
  add column destination_preferences jsonb not null default '[]'::jsonb
    check(jsonb_typeof(destination_preferences)='array' and jsonb_array_length(destination_preferences)<=8),
  add column financial_preferences jsonb not null default '{
    "maximumMonthlyExpenditureMinor":null,
    "upfrontAffordabilityMinor":null,
    "monthlyContributionMinor":null,
    "monthlyBufferMinor":null
  }'::jsonb check(jsonb_typeof(financial_preferences)='object'),
  add column recommendations_enabled boolean not null default true,
  add column feedback_processing_allowed boolean not null default false;

alter table public.cribwise_housing_profiles
  add constraint housing_financial_preferences_keys
    check(financial_preferences ?& array[
      'maximumMonthlyExpenditureMinor','upfrontAffordabilityMinor',
      'monthlyContributionMinor','monthlyBufferMinor'
    ]),
  add constraint housing_financial_preferences_values
    check(
      case when jsonb_typeof(financial_preferences->'maximumMonthlyExpenditureMinor')='null' then true
        when jsonb_typeof(financial_preferences->'maximumMonthlyExpenditureMinor')='number'
          then (financial_preferences->>'maximumMonthlyExpenditureMinor') ~ '^[0-9]+$'
            and (financial_preferences->>'maximumMonthlyExpenditureMinor')::numeric<=1000000000
        else false end
      and case when jsonb_typeof(financial_preferences->'upfrontAffordabilityMinor')='null' then true
        when jsonb_typeof(financial_preferences->'upfrontAffordabilityMinor')='number'
          then (financial_preferences->>'upfrontAffordabilityMinor') ~ '^[0-9]+$'
            and (financial_preferences->>'upfrontAffordabilityMinor')::numeric<=1000000000
        else false end
      and case when jsonb_typeof(financial_preferences->'monthlyContributionMinor')='null' then true
        when jsonb_typeof(financial_preferences->'monthlyContributionMinor')='number'
          then (financial_preferences->>'monthlyContributionMinor') ~ '^[0-9]+$'
            and (financial_preferences->>'monthlyContributionMinor')::numeric<=1000000000
        else false end
      and case when jsonb_typeof(financial_preferences->'monthlyBufferMinor')='null' then true
        when jsonb_typeof(financial_preferences->'monthlyBufferMinor')='number'
          then (financial_preferences->>'monthlyBufferMinor') ~ '^[0-9]+$'
            and (financial_preferences->>'monthlyBufferMinor')::numeric<=1000000000
        else false end
      and case when jsonb_typeof(financial_preferences->'maximumMonthlyExpenditureMinor')='number'
          and jsonb_typeof(financial_preferences->'monthlyBufferMinor')='number'
        then (financial_preferences->>'monthlyBufferMinor')::numeric<=
          (financial_preferences->>'maximumMonthlyExpenditureMinor')::numeric
        else true end
    );

create table public.cribwise_housing_profile_versions (
  profile_id uuid not null references public.cribwise_housing_profiles(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  version integer not null check(version>0),
  configuration jsonb not null check(jsonb_typeof(configuration)='object'),
  created_at timestamptz not null default clock_timestamp(),
  primary key(profile_id,version)
);
create index housing_profile_versions_owner
  on public.cribwise_housing_profile_versions(account_id,profile_id,version desc);
alter table public.cribwise_housing_profile_versions enable row level security;
revoke all on public.cribwise_housing_profile_versions from public,anon,authenticated;
grant select on public.cribwise_housing_profile_versions to authenticated;
create policy housing_profile_versions_owner
  on public.cribwise_housing_profile_versions for select to authenticated
  using(account_id=(select auth.uid()));

create function private.snapshot_cribwise_housing_profile()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.cribwise_housing_profile_versions(profile_id,account_id,version,configuration)
  values(new.id,new.account_id,new.version,to_jsonb(new))
  on conflict(profile_id,version) do nothing;
  return new;
end;
$$;
revoke all on function private.snapshot_cribwise_housing_profile() from public,anon,authenticated;
create trigger cribwise_housing_profile_snapshot
after insert or update on public.cribwise_housing_profiles
for each row execute function private.snapshot_cribwise_housing_profile();

insert into public.cribwise_housing_profile_versions(profile_id,account_id,version,configuration)
select id,account_id,version,to_jsonb(p)
from public.cribwise_housing_profiles p
on conflict(profile_id,version) do nothing;

create table public.cribwise_housing_feedback_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null,
  profile_version integer not null,
  event_type text not null check(event_type in (
    'shortlist_add','recommendation_rejection','recommendation_usefulness',
    'suggestion_accept','suggestion_dismiss'
  )),
  subject_listing_id uuid references public.cribwise_listings(id) on delete cascade,
  reason text check(reason in ('too_expensive','too_small','wrong_area','commute','condition','other')),
  observed_weekly_rent_minor bigint check(observed_weekly_rent_minor between 0 and 1000000000),
  observed_area text check(observed_area is null or length(btrim(observed_area)) between 1 and 200),
  useful boolean,
  suggestion_key text check(suggestion_key is null or length(suggestion_key) between 1 and 120),
  created_at timestamptz not null default clock_timestamp(),
  foreign key(profile_id,profile_version)
    references public.cribwise_housing_profile_versions(profile_id,version) on delete cascade,
  check((event_type='recommendation_rejection')=(reason is not null)),
  check(event_type not in ('shortlist_add','recommendation_rejection') or subject_listing_id is not null),
  check((event_type='recommendation_usefulness')=(useful is not null)),
  check(event_type not in ('suggestion_accept','suggestion_dismiss') or suggestion_key is not null)
);
create index housing_feedback_profile_history
  on public.cribwise_housing_feedback_events(account_id,profile_id,created_at desc);
alter table public.cribwise_housing_feedback_events enable row level security;
revoke all on public.cribwise_housing_feedback_events from public,anon,authenticated;
grant select,insert,delete on public.cribwise_housing_feedback_events to authenticated;
create policy housing_feedback_owner_read
  on public.cribwise_housing_feedback_events for select to authenticated
  using(account_id=(select auth.uid()));
create policy housing_feedback_owner_insert
  on public.cribwise_housing_feedback_events for insert to authenticated
  with check(
    account_id=(select auth.uid()) and
    exists(
      select 1 from public.cribwise_housing_profiles p
      where p.id=profile_id and p.account_id=(select auth.uid())
        and p.feedback_processing_allowed and p.version=profile_version
    )
  );
create policy housing_feedback_owner_delete
  on public.cribwise_housing_feedback_events for delete to authenticated
  using(account_id=(select auth.uid()));

create function public.reset_cribwise_housing_profile(p_id uuid,p_version integer)
returns void language plpgsql security definer set search_path='' as $$
declare
  who uuid := (select auth.uid());
  current_version integer;
begin
  if who is null then raise exception 'Sign in required'; end if;
  perform 1 from auth.users where id=who for update;
  select version into current_version from public.cribwise_housing_profiles
    where id=p_id and account_id=who for update;
  if current_version is distinct from p_version then
    raise exception 'Profile changed or unavailable';
  end if;
  delete from public.cribwise_housing_feedback_events
    where profile_id=p_id and account_id=who;
  update public.cribwise_housing_profiles set
    weekly_budget=null,
    preferred_areas='[]'::jsonb,
    hard_constraints='[]'::jsonb,
    weighted_preferences='[]'::jsonb,
    destination_preferences='[]'::jsonb,
    financial_preferences='{
      "maximumMonthlyExpenditureMinor":null,
      "upfrontAffordabilityMinor":null,
      "monthlyContributionMinor":null,
      "monthlyBufferMinor":null
    }'::jsonb,
    recommendations_enabled=true,
    feedback_processing_allowed=false,
    onboarding_completed=false
    where id=p_id and account_id=who;
end;
$$;
revoke all on function public.reset_cribwise_housing_profile(uuid,integer) from public,anon;
grant execute on function public.reset_cribwise_housing_profile(uuid,integer) to authenticated;

commit;
