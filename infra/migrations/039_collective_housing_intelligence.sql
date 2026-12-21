begin;

create function private.refresh_updated_at()
returns trigger language plpgsql set search_path=''
as $$
begin
  new.updated_at=clock_timestamp();
  return new;
end;
$$;
revoke all on function private.refresh_updated_at() from public,anon,authenticated;
create trigger group_member_preferences_refresh
  before update on public.cribwise_group_member_preferences
  for each row execute function private.refresh_updated_at();

create table public.cribwise_group_decision_snapshots (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  comparison_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  accepted_option text not null check(accepted_option in ('A','B')),
  decision_data jsonb not null check(
    jsonb_typeof(decision_data)='object' and
    octet_length(decision_data::text)<=100000 and
    decision_data ?& array[
      'householdDecisionVersion','acceptedOption','comparison',
      'sharedPreferences','preferenceVersions','results','evidenceReferences','calculationVersions'
    ] and decision_data->>'acceptedOption'=accepted_option and
    decision_data->'calculationVersions'->>'householdDecision'=decision_data->>'householdDecisionVersion'
  ),
  created_at timestamptz not null default clock_timestamp(),
  unique(id,group_id),
  foreign key(comparison_id,group_id)
    references public.cribwise_group_comparisons(id,group_id) on delete set null (comparison_id),
  foreign key(group_id)
    references public.cribwise_groups(id) on delete cascade
);
create index group_decision_snapshots_by_comparison
  on public.cribwise_group_decision_snapshots(group_id,comparison_id,created_at desc);
create function private.sanitize_snapshot_payload()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  comparison_record record;
  shared_preferences jsonb;
  preference_versions jsonb;
  results jsonb;
  evidence_references jsonb;
begin
  select c.id,c.title,c.option_a,c.option_b
    into comparison_record
    from public.cribwise_group_comparisons c
    where c.id=new.comparison_id and c.group_id=new.group_id;
  if not found then
    raise exception 'Comparison unavailable';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'householdMember',member_number,
    'hardConstraints',hard_constraints,
    'weightedPreferences',weighted_preferences
  ) order by member_number),'[]'::jsonb),
  coalesce(jsonb_agg(jsonb_build_object(
    'householdMember',member_number,
    'updatedAt',updated_at
  ) order by member_number),'[]'::jsonb)
    into shared_preferences,preference_versions
    from (
      select row_number() over(order by p.user_id)::integer as member_number,
        p.hard_constraints,p.weighted_preferences,p.updated_at
      from public.cribwise_group_member_preferences p
      where p.group_id=new.group_id and p.share_preferences
    ) shared;

  select coalesce(jsonb_agg(jsonb_build_object(
    'candidateId',left(item->>'candidateId',120),
    'collectiveSuitability',case
      when item->>'collectiveSuitability' ~ '^[0-9]{1,3}([.][0-9]{1,2})?$' then
        case when (item->>'collectiveSuitability')::numeric between 0 and 100
          then (item->>'collectiveSuitability')::numeric else null end
      else null end,
    'meanSuitability',case
      when item->>'meanSuitability' ~ '^[0-9]{1,3}([.][0-9]{1,2})?$' then
        case when (item->>'meanSuitability')::numeric between 0 and 100
          then (item->>'meanSuitability')::numeric else null end
      else null end,
    'minimumSuitability',case
      when item->>'minimumSuitability' ~ '^[0-9]{1,3}([.][0-9]{1,2})?$' then
        case when (item->>'minimumSuitability')::numeric between 0 and 100
          then (item->>'minimumSuitability')::numeric else null end
      else null end,
    'evaluationModel',case when item->>'evaluationModel' in ('average','minimum','balanced')
      then item->>'evaluationModel' else 'balanced' end,
    'mandatoryStatus',case when item->>'mandatoryStatus' in
      ('satisfied','violated','unknown','not_applicable')
      then item->>'mandatoryStatus' else 'unknown' end,
    'evidenceCoverage',jsonb_build_object(
      'covered',case when item->'evidenceCoverage'->>'covered' ~ '^[0-9]{1,6}$'
        then (item->'evidenceCoverage'->>'covered')::integer else 0 end,
      'relevant',case when item->'evidenceCoverage'->>'relevant' ~ '^[0-9]{1,6}$'
        then (item->'evidenceCoverage'->>'relevant')::integer else 0 end,
      'percent',case when item->'evidenceCoverage'->>'percent' ~ '^[0-9]{1,3}$' then
        case when (item->'evidenceCoverage'->>'percent')::integer between 0 and 100
          then (item->'evidenceCoverage'->>'percent')::integer else null end
        else null end
    ),
    'limitations',case
      when item->>'mandatoryStatus'='violated'
        then jsonb_build_array('At least one mandatory requirement is violated; suitability does not override it.')
      when item->>'mandatoryStatus'='unknown'
        then jsonb_build_array('At least one mandatory requirement is unknown because evidence is missing or conflicting.')
      else '[]'::jsonb end
  ) order by ordinal),'[]'::jsonb)
    into results
    from jsonb_array_elements(case
      when jsonb_typeof(new.decision_data->'results')='array' then new.decision_data->'results'
      else '[]'::jsonb end) with ordinality as rows(item,ordinal)
    where ordinal<=10;

  select coalesce(jsonb_agg(jsonb_build_object(
    'side',source.side,
    'type','listing_source',
    'url',source.url
  ) order by source.side),'[]'::jsonb)
    into evidence_references
    from (
      select 'A'::text as side,comparison_record.option_a->>'sourceUrl' as url
      union all
      select 'B'::text,comparison_record.option_b->>'sourceUrl'
    ) source
    where source.url is not null and length(source.url)<=2000;

  new.decision_data=jsonb_build_object(
    'householdDecisionVersion','household-decision-v2',
    'acceptedOption',new.accepted_option,
    'comparison',jsonb_build_object(
      'id',comparison_record.id,
      'title',comparison_record.title,
      'optionA',comparison_record.option_a,
      'optionB',comparison_record.option_b
    ),
    'sharedPreferences',shared_preferences,
    'preferenceVersions',preference_versions,
    'results',results,
    'evidenceReferences',evidence_references,
    'calculationVersions',jsonb_build_object(
      'householdDecision','household-decision-v2',
      'comparisonDecision','comparison-decision-v1',
      'normalisation','housing-normalisation-v1'
    )
  );
  return new;
end;
$$;
revoke all on function private.sanitize_snapshot_payload() from public,anon,authenticated;
create trigger group_decision_snapshots_sanitize
  before insert on public.cribwise_group_decision_snapshots
  for each row execute function private.sanitize_snapshot_payload();
alter table public.cribwise_group_decision_snapshots enable row level security;
revoke all on public.cribwise_group_decision_snapshots from public,anon,authenticated;
grant select,insert on public.cribwise_group_decision_snapshots to authenticated;
create policy group_decision_snapshots_member_read on public.cribwise_group_decision_snapshots
  for select to authenticated using(group_id in (select private.cribwise_member_group_ids()));
create policy group_decision_snapshots_unanimous_insert on public.cribwise_group_decision_snapshots
  for insert to authenticated with check(
    created_by=(select auth.uid()) and
    group_id in (select private.cribwise_member_group_ids()) and
    exists(select 1 from public.cribwise_group_members m
      where m.group_id=cribwise_group_decision_snapshots.group_id) and
    not exists(
      select 1 from public.cribwise_group_members m
      left join public.cribwise_group_votes v
        on v.group_id=m.group_id
        and v.comparison_id=cribwise_group_decision_snapshots.comparison_id
        and v.user_id=m.user_id
      where m.group_id=cribwise_group_decision_snapshots.group_id and
        (v.user_id is null or v.selected_option<>cribwise_group_decision_snapshots.accepted_option)
    )
  );

create table public.cribwise_group_viewing_reminders (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  viewing_id uuid not null,
  user_id uuid not null,
  remind_before_minutes integer not null check(remind_before_minutes in (15,30,60,1440)),
  remind_at timestamptz not null,
  acknowledged_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique(viewing_id,user_id),
  foreign key(viewing_id,group_id)
    references public.cribwise_group_viewings(id,group_id) on delete cascade,
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade
);
create index group_viewing_reminders_due
  on public.cribwise_group_viewing_reminders(user_id,remind_at)
  where acknowledged_at is null;
alter table public.cribwise_group_viewing_reminders enable row level security;
revoke all on public.cribwise_group_viewing_reminders from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_viewing_reminders to authenticated;
create policy group_viewing_reminders_owner on public.cribwise_group_viewing_reminders
  for all to authenticated
  using(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));

create table public.cribwise_group_viewing_observations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  viewing_id uuid not null,
  created_by uuid not null,
  option_side text not null check(option_side in ('A','B')),
  observation text not null check(char_length(btrim(observation)) between 1 and 2000),
  visibility text not null default 'private' check(visibility in ('private','group_shared')),
  created_at timestamptz not null default clock_timestamp(),
  foreign key(viewing_id,group_id)
    references public.cribwise_group_viewings(id,group_id) on delete cascade,
  foreign key(group_id,created_by)
    references public.cribwise_group_members(group_id,user_id) on delete cascade
);
create index group_viewing_observations_by_viewing
  on public.cribwise_group_viewing_observations(group_id,viewing_id,created_at);
alter table public.cribwise_group_viewing_observations enable row level security;
revoke all on public.cribwise_group_viewing_observations from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_viewing_observations to authenticated;
create policy group_viewing_observations_member_read on public.cribwise_group_viewing_observations
  for select to authenticated using(
    created_by=(select auth.uid()) or
    (visibility='group_shared' and group_id in (select private.cribwise_member_group_ids()))
  );
create policy group_viewing_observations_owner_write on public.cribwise_group_viewing_observations
  for all to authenticated
  using(created_by=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(created_by=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));

create table public.cribwise_group_outcome_feedback (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  snapshot_id uuid not null,
  user_id uuid not null,
  affordability text not null check(affordability in ('within','stretched','over','unknown')),
  commute_experience text not null check(commute_experience in ('better','as_expected','worse','unknown')),
  satisfaction smallint check(satisfaction is null or satisfaction between 1 and 5),
  context text not null default '' check(char_length(context)<=1200),
  visibility text not null default 'private' check(visibility in ('private','group_shared')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(snapshot_id,user_id),
  foreign key(snapshot_id,group_id)
    references public.cribwise_group_decision_snapshots(id,group_id) on delete cascade,
  foreign key(group_id,user_id)
    references public.cribwise_group_members(group_id,user_id) on delete cascade,
  check(affordability<>'unknown' or commute_experience<>'unknown' or satisfaction is not null or context='')
);
create index group_outcome_feedback_by_snapshot
  on public.cribwise_group_outcome_feedback(group_id,snapshot_id,created_at);
create trigger group_outcome_feedback_refresh
  before update on public.cribwise_group_outcome_feedback
  for each row execute function private.refresh_updated_at();
alter table public.cribwise_group_outcome_feedback enable row level security;
revoke all on public.cribwise_group_outcome_feedback from public,anon,authenticated;
grant select,insert,update,delete on public.cribwise_group_outcome_feedback to authenticated;
create policy group_outcome_feedback_member_read on public.cribwise_group_outcome_feedback
  for select to authenticated using(
    user_id=(select auth.uid()) or
    (visibility='group_shared' and group_id in (select private.cribwise_member_group_ids()))
  );
create policy group_outcome_feedback_owner_write on public.cribwise_group_outcome_feedback
  for all to authenticated
  using(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()))
  with check(user_id=(select auth.uid()) and group_id in (select private.cribwise_member_group_ids()));

commit;
