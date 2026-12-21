begin;

create table public.cribwise_group_shortlists (
  group_id uuid not null,
  comparison_id uuid not null,
  user_id uuid not null,
  selected_option text not null check(selected_option in ('A','B')),
  created_at timestamptz not null default clock_timestamp(),
  primary key(group_id,comparison_id,user_id),
  foreign key(comparison_id,group_id)
    references public.cribwise_group_comparisons(id,group_id) on delete cascade,
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade
);
alter table public.cribwise_group_shortlists enable row level security;
revoke all on public.cribwise_group_shortlists from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_shortlists to authenticated;
create policy group_shortlists_member_read on public.cribwise_group_shortlists
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_shortlists_member_write on public.cribwise_group_shortlists
  for all to authenticated
  using(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));

create table public.cribwise_group_discussions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  comparison_id uuid,
  created_by uuid not null,
  body text not null check(char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp(),
  foreign key(group_id,created_by)
    references public.cribwise_group_members(group_id,user_id) on delete cascade,
  foreign key(comparison_id,group_id)
    references public.cribwise_group_comparisons(id,group_id) on delete cascade
);
create index group_discussions_by_comparison
  on public.cribwise_group_discussions(group_id,comparison_id,created_at);
alter table public.cribwise_group_discussions enable row level security;
revoke all on public.cribwise_group_discussions from public,anon,authenticated;
grant select,insert,delete on public.cribwise_group_discussions to authenticated;
create policy group_discussions_member_read on public.cribwise_group_discussions
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_discussions_member_insert on public.cribwise_group_discussions
  for insert to authenticated with check(
    created_by=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids())
  );
create policy group_discussions_creator_delete on public.cribwise_group_discussions
  for delete to authenticated using(created_by=(select auth.uid()));

create table public.cribwise_group_viewings (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  comparison_id uuid not null,
  created_by uuid not null,
  starts_at timestamptz not null,
  notes text not null default '' check(char_length(notes)<=1000),
  created_at timestamptz not null default clock_timestamp(),
  unique(id,group_id),
  foreign key(group_id,created_by)
    references public.cribwise_group_members(group_id,user_id) on delete cascade,
  foreign key(comparison_id,group_id)
    references public.cribwise_group_comparisons(id,group_id) on delete cascade
);
create index group_viewings_by_group on public.cribwise_group_viewings(group_id,starts_at);
alter table public.cribwise_group_viewings enable row level security;
revoke all on public.cribwise_group_viewings from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_viewings to authenticated;
create policy group_viewings_member_read on public.cribwise_group_viewings
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_viewings_member_insert on public.cribwise_group_viewings
  for insert to authenticated with check(
    created_by=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids())
  );
create policy group_viewings_creator_update on public.cribwise_group_viewings
  for update to authenticated
  using(created_by=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(created_by=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));
create policy group_viewings_creator_delete on public.cribwise_group_viewings
  for delete to authenticated using(created_by=(select auth.uid()));

create table public.cribwise_group_viewing_responses (
  viewing_id uuid not null,
  group_id uuid not null,
  user_id uuid not null,
  response text not null check(response in ('attending','maybe','unable')),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(viewing_id,user_id),
  foreign key(viewing_id,group_id)
    references public.cribwise_group_viewings(id,group_id) on delete cascade,
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade
);
alter table public.cribwise_group_viewing_responses enable row level security;
revoke all on public.cribwise_group_viewing_responses from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_viewing_responses to authenticated;
create policy group_viewing_responses_member_read on public.cribwise_group_viewing_responses
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_viewing_responses_member_write on public.cribwise_group_viewing_responses
  for all to authenticated
  using(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));

commit;
