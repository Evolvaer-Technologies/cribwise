begin;

alter table public.cribwise_group_comparisons add constraint group_comparison_id_group_unique
  unique(id,group_id);

create table public.cribwise_group_member_preferences (
  group_id uuid not null,
  user_id uuid not null,
  share_preferences boolean not null default false,
  hard_constraints jsonb not null default '[]'::jsonb
    check(jsonb_typeof(hard_constraints)='array' and jsonb_array_length(hard_constraints)<=40),
  weighted_preferences jsonb not null default '[]'::jsonb
    check(jsonb_typeof(weighted_preferences)='array' and jsonb_array_length(weighted_preferences)<=40),
  affordability_status text check(affordability_status is null or
    affordability_status in ('within','over','unknown')),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(group_id,user_id),
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade,
  check(share_preferences or affordability_status is null)
);
alter table public.cribwise_group_member_preferences enable row level security;
revoke all on public.cribwise_group_member_preferences from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_member_preferences to authenticated;
create policy group_member_preference_read on public.cribwise_group_member_preferences
  for select to authenticated using (
    user_id=(select auth.uid()) or
    (share_preferences and group_id in (select private.cribwise_member_group_ids()))
  );
create policy group_member_preference_write on public.cribwise_group_member_preferences
  for all to authenticated
  using(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));

create table public.cribwise_group_private_inputs (
  group_id uuid not null,
  user_id uuid not null,
  weekly_limit_minor bigint check(weekly_limit_minor is null or weekly_limit_minor between 0 and 1000000000),
  destinations jsonb not null default '[]'::jsonb
    check(jsonb_typeof(destinations)='array' and jsonb_array_length(destinations)<=8),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(group_id,user_id),
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade
);
alter table public.cribwise_group_private_inputs enable row level security;
revoke all on public.cribwise_group_private_inputs from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_private_inputs to authenticated;
create policy group_private_inputs_owner on public.cribwise_group_private_inputs
  for all to authenticated
  using(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));

create table public.cribwise_group_requirements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.cribwise_groups(id) on delete cascade,
  created_by uuid not null,
  requirement jsonb not null check(jsonb_typeof(requirement)='object'),
  created_at timestamptz not null default clock_timestamp(),
  unique(id,group_id),
  foreign key(group_id,created_by)
    references public.cribwise_group_members(group_id,user_id) on delete cascade
);
create index group_requirements_by_group on public.cribwise_group_requirements(group_id,created_at desc);
alter table public.cribwise_group_requirements enable row level security;
revoke all on public.cribwise_group_requirements from public,anon,authenticated;
grant select,insert,delete on public.cribwise_group_requirements to authenticated;
create policy group_requirements_member_read on public.cribwise_group_requirements
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_requirements_member_insert on public.cribwise_group_requirements
  for insert to authenticated with check(
    created_by=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids())
  );
create policy group_requirements_creator_delete on public.cribwise_group_requirements
  for delete to authenticated using(created_by=(select auth.uid()));

create table public.cribwise_group_requirement_votes (
  requirement_id uuid not null,
  group_id uuid not null,
  user_id uuid not null,
  agreed boolean not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key(requirement_id,user_id),
  foreign key(requirement_id,group_id)
    references public.cribwise_group_requirements(id,group_id) on delete cascade,
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade
);
alter table public.cribwise_group_requirement_votes enable row level security;
revoke all on public.cribwise_group_requirement_votes from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_requirement_votes to authenticated;
create policy group_requirement_votes_member_read on public.cribwise_group_requirement_votes
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_requirement_votes_member_write on public.cribwise_group_requirement_votes
  for all to authenticated
  using(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));

create table public.cribwise_group_votes (
  comparison_id uuid not null references public.cribwise_group_comparisons(id) on delete cascade,
  group_id uuid not null,
  user_id uuid not null,
  selected_option text not null check(selected_option in ('A','B')),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(comparison_id,user_id),
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade,
  foreign key(comparison_id,group_id)
    references public.cribwise_group_comparisons(id,group_id) on delete cascade
);
alter table public.cribwise_group_votes enable row level security;
revoke all on public.cribwise_group_votes from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_votes to authenticated;
create policy group_votes_member_read on public.cribwise_group_votes
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_votes_member_write on public.cribwise_group_votes
  for all to authenticated
  using(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));
create table public.cribwise_group_allocations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.cribwise_groups(id) on delete cascade,
  comparison_id uuid references public.cribwise_group_comparisons(id) on delete set null,
  created_by uuid not null,
  plan jsonb not null check(jsonb_typeof(plan)='object'),
  created_at timestamptz not null default clock_timestamp(),
  unique(id,group_id),
  foreign key(group_id,created_by)
    references public.cribwise_group_members(group_id,user_id) on delete cascade,
  foreign key(comparison_id,group_id)
    references public.cribwise_group_comparisons(id,group_id) on delete set null (comparison_id)
);
create index group_allocations_by_group on public.cribwise_group_allocations(group_id,created_at desc);
alter table public.cribwise_group_allocations enable row level security;
revoke all on public.cribwise_group_allocations from public,anon,authenticated;
grant select,insert,delete on public.cribwise_group_allocations to authenticated;
create policy group_allocations_member_read on public.cribwise_group_allocations
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_allocations_member_insert on public.cribwise_group_allocations
  for insert to authenticated with check(
    created_by=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids())
  );
create policy group_allocations_creator_delete on public.cribwise_group_allocations
  for delete to authenticated using(created_by=(select auth.uid()));

create table public.cribwise_group_allocation_votes (
  allocation_id uuid not null references public.cribwise_group_allocations(id) on delete cascade,
  group_id uuid not null,
  user_id uuid not null,
  agreed boolean not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key(allocation_id,user_id),
  foreign key(allocation_id,group_id)
    references public.cribwise_group_allocations(id,group_id) on delete cascade,
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade
);
alter table public.cribwise_group_allocation_votes enable row level security;
revoke all on public.cribwise_group_allocation_votes from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_allocation_votes to authenticated;
create policy group_allocation_votes_member_read on public.cribwise_group_allocation_votes
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_allocation_votes_member_write on public.cribwise_group_allocation_votes
  for all to authenticated
  using(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));
commit;
