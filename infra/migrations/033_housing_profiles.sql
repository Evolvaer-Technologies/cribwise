begin;

create table public.cribwise_housing_profiles (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 80),
  household_type text not null check(household_type in (
    'individual','couple','family','student','professional','shared_household','custom'
  )),
  weekly_budget integer check(weekly_budget between 80 and 500),
  preferred_areas jsonb not null default '[]'::jsonb,
  hard_constraints jsonb not null default '[]'::jsonb,
  weighted_preferences jsonb not null default '[]'::jsonb,
  onboarding_completed boolean not null default false,
  is_default boolean not null default false,
  version integer not null default 1 check(version>0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check(jsonb_typeof(preferred_areas)='array' and jsonb_array_length(preferred_areas)<=5),
  check(jsonb_typeof(hard_constraints)='array' and jsonb_array_length(hard_constraints)<=40),
  check(jsonb_typeof(weighted_preferences)='array' and jsonb_array_length(weighted_preferences)<=40)
);

create unique index cribwise_housing_profile_default
  on public.cribwise_housing_profiles(account_id) where is_default;
create index cribwise_housing_profile_owner
  on public.cribwise_housing_profiles(account_id,updated_at desc);

create function private.version_cribwise_housing_profile()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.account_id is distinct from old.account_id or new.id is distinct from old.id
    then raise exception 'Profile ownership and identity cannot be changed'; end if;
  new.version:=old.version+1;
  new.updated_at:=clock_timestamp();
  return new;
end;
$$;
revoke all on function private.version_cribwise_housing_profile() from public,anon,authenticated;
create trigger cribwise_housing_profile_version
before update on public.cribwise_housing_profiles
for each row execute function private.version_cribwise_housing_profile();

alter table public.cribwise_housing_profiles enable row level security;
revoke all on public.cribwise_housing_profiles from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_housing_profiles to authenticated;
create policy housing_profiles_owner on public.cribwise_housing_profiles for all to authenticated
  using(account_id=(select auth.uid()))
  with check(account_id=(select auth.uid()));

insert into public.cribwise_housing_profiles(
  account_id,name,household_type,weekly_budget,preferred_areas,onboarding_completed,is_default
)
select
  u.id,
  coalesce(nullif(left(btrim(u.raw_user_meta_data#>>'{cribwise,name}'),80),''),'My housing profile'),
  case
    when u.raw_user_meta_data#>>'{cribwise,year}'='Sharing' then 'shared_household'
    when u.raw_user_meta_data#>>'{cribwise,year}'='Renting with family' then 'family'
    when u.raw_user_meta_data#>>'{cribwise,year}' in ('First year','Second year','Final year','Postgraduate') then 'student'
    when u.raw_user_meta_data#>>'{cribwise,year}'='Solo renter' then 'individual'
    else 'individual'
  end,
  case when (u.raw_user_meta_data#>>'{cribwise,budget}') ~ '^[0-9]{2,3}$' then
    case when (u.raw_user_meta_data#>>'{cribwise,budget}')::integer between 80 and 500
      then (u.raw_user_meta_data#>>'{cribwise,budget}')::integer else null end
    else null end,
  coalesce((
    select jsonb_agg(area order by position)
    from (
      select to_jsonb(left(btrim(value#>>'{}'),80)) as area, ordinality as position
      from jsonb_array_elements(
        case when jsonb_typeof(u.raw_user_meta_data#>'{cribwise,areas}')='array'
          then u.raw_user_meta_data#>'{cribwise,areas}' else '[]'::jsonb end
      ) with ordinality as legacy_area(value,ordinality)
      where jsonb_typeof(value)='string' and btrim(value#>>'{}')<>''
      order by ordinality
      limit 5
    ) valid_areas
  ),'[]'::jsonb),
  true,true
from auth.users u
where not exists(
  select 1 from public.cribwise_housing_profiles p where p.account_id=u.id
);

create function public.set_cribwise_housing_profile_default(p_id uuid,p_version integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  who uuid := (select auth.uid());
  current_version integer;
begin
  if who is null then raise exception 'Sign in required'; end if;
  perform 1 from auth.users where id=who for update;
  select version into current_version from public.cribwise_housing_profiles
    where id=p_id and account_id=who for update;
  if current_version is distinct from p_version then raise exception 'Profile changed or unavailable'; end if;
  update public.cribwise_housing_profiles set is_default=false
    where account_id=who and is_default and id<>p_id;
  update public.cribwise_housing_profiles set is_default=true
    where id=p_id and account_id=who;
  return p_id;
end;
$$;
revoke all on function public.set_cribwise_housing_profile_default(uuid,integer) from public,anon;
grant execute on function public.set_cribwise_housing_profile_default(uuid,integer) to authenticated;

commit;
