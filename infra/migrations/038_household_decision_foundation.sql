begin;

create table public.cribwise_group_profiles (
  group_id uuid primary key references public.cribwise_groups(id) on delete cascade,
  household_type text not null check(household_type in (
    'couple','family','students','professionals','friends','other'
  )),
  updated_at timestamptz not null default clock_timestamp()
);
alter table public.cribwise_group_profiles enable row level security;
revoke all on public.cribwise_group_profiles from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_profiles to authenticated;
create policy group_profiles_member_read on public.cribwise_group_profiles
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_profiles_owner_write on public.cribwise_group_profiles
  for all to authenticated
  using(exists(select 1 from public.cribwise_groups g
    where g.id=group_id and g.owner_id=(select auth.uid())))
  with check(exists(select 1 from public.cribwise_groups g
    where g.id=group_id and g.owner_id=(select auth.uid())));

alter table public.cribwise_group_member_preferences
  add column share_budget_for_affordability boolean not null default false;
alter table public.cribwise_group_private_inputs
  add column monthly_limit_minor bigint check(monthly_limit_minor is null or monthly_limit_minor between 0 and 1000000000),
  add column upfront_limit_minor bigint check(upfront_limit_minor is null or upfront_limit_minor between 0 and 1000000000),
  add column tenancy_limit_minor bigint check(tenancy_limit_minor is null or tenancy_limit_minor between 0 and 1000000000),
  add column tenancy_weeks integer check(tenancy_weeks is null or tenancy_weeks between 1 and 520);
alter table public.cribwise_group_private_inputs
  add constraint household_tenancy_budget_period_pair
  check((tenancy_limit_minor is null)=(tenancy_weeks is null));

create function public.get_cribwise_group_budget_totals(p_group_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not exists(
    select 1 from public.cribwise_group_members m
    where m.group_id=p_group_id and m.user_id=(select auth.uid())
  ) then
    raise exception 'Household unavailable';
  end if;

  with members as (
    select m.user_id,
      coalesce(p.share_budget_for_affordability,false) as shared,
      i.weekly_limit_minor,i.monthly_limit_minor,i.upfront_limit_minor,
      i.tenancy_limit_minor,i.tenancy_weeks
    from public.cribwise_group_members m
    left join public.cribwise_group_member_preferences p
      on p.group_id=m.group_id and p.user_id=m.user_id
    left join public.cribwise_group_private_inputs i
      on i.group_id=m.group_id and i.user_id=m.user_id
    where m.group_id=p_group_id
  ), totals as (
    select count(*)::integer as members,
      count(*) filter(where shared and weekly_limit_minor is not null)::integer as weekly_count,
      sum(weekly_limit_minor) filter(where shared)::numeric as weekly_total,
      count(*) filter(where shared and monthly_limit_minor is not null)::integer as monthly_count,
      sum(monthly_limit_minor) filter(where shared)::numeric as monthly_total,
      count(*) filter(where shared and upfront_limit_minor is not null)::integer as upfront_count,
      sum(upfront_limit_minor) filter(where shared)::numeric as upfront_total,
      count(*) filter(where shared and tenancy_limit_minor is not null)::integer as tenancy_count,
      sum(tenancy_limit_minor) filter(where shared)::numeric as tenancy_total,
      min(tenancy_weeks) filter(where shared and tenancy_limit_minor is not null) as tenancy_weeks_min,
      max(tenancy_weeks) filter(where shared and tenancy_limit_minor is not null) as tenancy_weeks_max
    from members
  )
  select jsonb_build_object(
    'memberCount',members,
    'weekly',jsonb_build_object(
      'minorUnits',case when weekly_count>0 then weekly_total else null end,
      'contributors',weekly_count,'complete',members>0 and weekly_count=members),
    'monthly',jsonb_build_object(
      'minorUnits',case when monthly_count>0 then monthly_total else null end,
      'contributors',monthly_count,'complete',members>0 and monthly_count=members),
    'upfront',jsonb_build_object(
      'minorUnits',case when upfront_count>0 then upfront_total else null end,
      'contributors',upfront_count,'complete',members>0 and upfront_count=members),
    'tenancy',jsonb_build_object(
      'minorUnits',case when tenancy_count>0 and tenancy_weeks_min=tenancy_weeks_max
        then tenancy_total else null end,
      'contributors',tenancy_count,
      'weeks',case when tenancy_weeks_min=tenancy_weeks_max then tenancy_weeks_min else null end,
      'complete',members>0 and tenancy_count=members and tenancy_weeks_min=tenancy_weeks_max)
  ) into result from totals;
  return result;
end;
$$;
revoke all on function public.get_cribwise_group_budget_totals(uuid) from public,anon;
grant execute on function public.get_cribwise_group_budget_totals(uuid) to authenticated;

commit;
