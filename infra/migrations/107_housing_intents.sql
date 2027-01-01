begin;

create table public.cribwise_housing_intents (
  id uuid not null,
  account_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key uuid not null,
  name text not null default '' check(length(name)<=120),
  state text not null default 'draft' check(state in ('draft','active','paused','fulfilled','archived')),
  step integer not null default 0 check(step between 0 and 5),
  group_id uuid references public.cribwise_groups(id) on delete set null,
  profile_id uuid references public.cribwise_housing_profiles(id) on delete set null,
  goal text not null default 'Rent' check(goal in (
    'Rent','Relocate','Student accommodation','Shared accommodation','Explore','Household search'
  )),
  urgency text not null default 'Exploring' check(urgency in ('Exploring','Soon','Urgent')),
  move_in date,
  review_date date,
  notifications text not null default 'Off' check(notifications in ('Off','Daily','Weekly')),
  location jsonb not null default '{}'::jsonb check(
    jsonb_typeof(location)='object' and pg_column_size(location)<=8000),
  budget jsonb not null default '{}'::jsonb check(
    jsonb_typeof(budget)='object' and pg_column_size(budget)<=8000),
  requirements jsonb not null default '{}'::jsonb check(
    jsonb_typeof(requirements)='object' and pg_column_size(requirements)<=12000),
  version integer not null default 1 check(version>0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(account_id,id),
  unique(account_id,idempotency_key),
  check(profile_id is null or account_id is not null),
  check(state<>'active' or (length(btrim(name))>0 and
    nullif(btrim(coalesce(location->>'primary','')),'') is not null))
);
create index cribwise_housing_intent_account on public.cribwise_housing_intents(account_id,state,updated_at desc);
create index cribwise_housing_intent_group on public.cribwise_housing_intents(group_id) where group_id is not null;

create function private.version_cribwise_housing_intent()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.account_id is distinct from old.account_id or new.id is distinct from old.id then
    raise exception 'Housing intention ownership and identity cannot change';
  end if;
  new.version:=old.version+1;
  new.updated_at:=clock_timestamp();
  return new;
end $$;
revoke all on function private.version_cribwise_housing_intent() from public,anon,authenticated,service_role;
create trigger cribwise_housing_intent_version
before update on public.cribwise_housing_intents
for each row execute function private.version_cribwise_housing_intent();

alter table public.cribwise_housing_intents enable row level security;
revoke all on public.cribwise_housing_intents from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.cribwise_housing_intents to authenticated;

create policy housing_intents_owner_read on public.cribwise_housing_intents
  for select to authenticated using(
    account_id=(select auth.uid())
    or (group_id is not null and group_id in (select private.cribwise_member_group_ids()))
  );
create policy housing_intents_owner_insert on public.cribwise_housing_intents
  for insert to authenticated
  with check(
    account_id=(select auth.uid())
    and (group_id is null or exists(
      select 1 from public.cribwise_groups g where g.id=group_id and g.owner_id=(select auth.uid())
    ))
  );
create policy housing_intents_owner_update on public.cribwise_housing_intents
  for update to authenticated
  using(account_id=(select auth.uid()))
  with check(account_id=(select auth.uid()));
create policy housing_intents_owner_delete on public.cribwise_housing_intents
  for delete to authenticated using(account_id=(select auth.uid()));

create function public.save_cribwise_housing_intent(
  p_id uuid,p_expected_version integer,p_idempotency_key uuid,p_intent jsonb
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  old public.cribwise_housing_intents;
  idem public.cribwise_housing_intents;
  state text;
  profile_id uuid;
  group_id uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_id is null or p_idempotency_key is null or jsonb_typeof(p_intent)<> 'object'
    then raise exception 'Invalid housing intent'; end if;
  if p_intent - array[
    'name','state','step','groupId','profileId','goal','urgency','moveIn','reviewDate',
    'notifications','location','budget','requirements'
  ] <> '{}'::jsonb then raise exception 'Invalid housing intent fields'; end if;
  state:=coalesce(p_intent->>'state','draft');
  if state not in ('draft','active','paused','fulfilled','archived') then raise exception 'Invalid intent state'; end if;
  profile_id:=nullif(p_intent->>'profileId','')::uuid;
  group_id:=nullif(p_intent->>'groupId','')::uuid;
  if profile_id is not null and not exists(
    select 1 from public.cribwise_housing_profiles p
    where p.id=profile_id and p.account_id=who
  ) then raise exception 'Profile unavailable'; end if;
  if group_id is not null and not exists(
    select 1 from public.cribwise_groups g where g.id=group_id and g.owner_id=who
  ) then raise exception 'Only the group owner can create this intention'; end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text,107));
  select * into idem from public.cribwise_housing_intents
    where account_id=who and idempotency_key=p_idempotency_key;
  if found then
    return public.cribwise_housing_intent(idem.id);
  end if;
  select * into old from public.cribwise_housing_intents where account_id=who and id=p_id;
  if found then
    if p_expected_version is null or old.version<>p_expected_version then raise exception 'Intent changed'; end if;
    if old.state='archived' then raise exception 'Archived intent cannot change'; end if;
    if old.state='draft' and state not in ('draft','active','archived') then raise exception 'Invalid transition'; end if;
    if old.state='active' and state not in ('active','paused','fulfilled','archived') then raise exception 'Invalid transition'; end if;
    if old.state='paused' and state not in ('paused','active','fulfilled','archived') then raise exception 'Invalid transition'; end if;
    if old.state='fulfilled' and state not in ('fulfilled','archived') then raise exception 'Invalid transition'; end if;
    update public.cribwise_housing_intents i set
      name=coalesce(nullif(btrim(p_intent->>'name'),''),i.name),
      state=state,
      step=least(5,greatest(0,coalesce((p_intent->>'step')::integer,i.step))),
      group_id=group_id,
      profile_id=profile_id,
      goal=coalesce(p_intent->>'goal',i.goal),
      urgency=coalesce(p_intent->>'urgency',i.urgency),
      move_in=coalesce((nullif(p_intent->>'moveIn',''))::date,i.move_in),
      review_date=coalesce((nullif(p_intent->>'reviewDate',''))::date,i.review_date),
      notifications=coalesce(p_intent->>'notifications',i.notifications),
      location=coalesce(p_intent->'location',i.location),
      budget=coalesce(p_intent->'budget',i.budget),
      requirements=coalesce(p_intent->'requirements',i.requirements),
      idempotency_key=p_idempotency_key
    where i.account_id=who and i.id=p_id
    returning * into old;
  else
    if state not in ('draft','active') then raise exception 'New intent cannot start in that state'; end if;
    insert into public.cribwise_housing_intents(
      id,account_id,idempotency_key,name,state,step,group_id,profile_id,goal,urgency,
      move_in,review_date,notifications,location,budget,requirements
    ) values(
      p_id,who,p_idempotency_key,coalesce(nullif(btrim(p_intent->>'name'),''),''),
      state,least(5,greatest(0,coalesce((p_intent->>'step')::integer,0))),
      group_id,profile_id,coalesce(p_intent->>'goal','Rent'),
      coalesce(p_intent->>'urgency','Exploring'),
      nullif(p_intent->>'moveIn','')::date,
      nullif(p_intent->>'reviewDate','')::date,
      coalesce(p_intent->>'notifications','Off'),
      coalesce(p_intent->'location','{}'),coalesce(p_intent->'budget','{}'),
      coalesce(p_intent->'requirements','{}')
    ) returning * into old;
  end if;
  return public.cribwise_housing_intent(old.id);
end $$;

create function public.cribwise_housing_intent(p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((
    select jsonb_build_object(
      'id',i.id,'accountId',i.account_id,'name',i.name,'state',i.state,'step',i.step,
      'groupId',i.group_id,'profileId',i.profile_id,'goal',i.goal,'urgency',i.urgency,
      'moveIn',i.move_in,'reviewDate',i.review_date,'notifications',i.notifications,
      'location',i.location,'budget',i.budget,'requirements',i.requirements,'version',i.version
    )
    from public.cribwise_housing_intents i
    where i.id=p_id and (i.account_id=auth.uid()
      or (i.group_id is not null and i.group_id in (select private.cribwise_member_group_ids())))
  ),'null'::jsonb)
$$;

revoke all on function public.save_cribwise_housing_intent(uuid,integer,uuid,jsonb),
  public.cribwise_housing_intent(uuid) from public,anon;
grant execute on function public.save_cribwise_housing_intent(uuid,integer,uuid,jsonb),
  public.cribwise_housing_intent(uuid) to authenticated;

commit;
