begin;

create table cribwise_business.relocation_programmes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references cribwise_commerce.organizations(id) on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 160),
  description text check(description is null or length(btrim(description)) between 1 and 1000),
  status text not null default 'draft' check(status in ('draft','open','paused','closed')),
  participant_capacity integer not null check(participant_capacity between 1 and 10000),
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check(ends_at is null or starts_at is null or ends_at>starts_at)
);
create index business_programmes_org on cribwise_business.relocation_programmes(organization_id,status);

create table cribwise_business.programme_workplaces (
  programme_id uuid not null references cribwise_business.relocation_programmes(id) on delete cascade,
  workplace_id uuid not null references cribwise_business.workplaces(id) on delete cascade,
  primary key(programme_id,workplace_id)
);

create table cribwise_business.programme_participants (
  programme_id uuid not null references cribwise_business.relocation_programmes(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active' check(status in ('active','paused','completed','removed')),
  joined_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key(programme_id,account_id)
);
create index business_participants_account on cribwise_business.programme_participants(account_id,programme_id,status);

alter table cribwise_business.relocation_programmes enable row level security;
alter table cribwise_business.programme_workplaces enable row level security;
alter table cribwise_business.programme_participants enable row level security;
revoke all on cribwise_business.relocation_programmes,
  cribwise_business.programme_workplaces,cribwise_business.programme_participants
  from public,anon,authenticated,service_role;

create function public.create_cribwise_relocation_programme(
  p_organization_id uuid,p_name text,p_description text,p_capacity integer,
  p_starts_at timestamptz default null,p_ends_at timestamptz default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  result uuid;
begin
  if not cribwise_business.has_role(p_organization_id,array['owner','manager','coordinator'])
    then raise exception 'Programme administration unavailable'; end if;
  if length(btrim(p_name)) not between 1 and 160
    or p_capacity is null or p_capacity not between 1 and 10000
    or p_ends_at is not null and p_starts_at is not null and p_ends_at<=p_starts_at
    then raise exception 'Invalid relocation programme'; end if;
  insert into cribwise_business.relocation_programmes(
    organization_id,name,description,participant_capacity,starts_at,ends_at)
  values(p_organization_id,btrim(p_name),nullif(btrim(p_description),''),
    p_capacity,p_starts_at,p_ends_at)
  returning id into result;
  return result;
end $$;
revoke all on function public.create_cribwise_relocation_programme(uuid,text,text,integer,timestamptz,timestamptz)
  from public,anon,authenticated;
grant execute on function public.create_cribwise_relocation_programme(uuid,text,text,integer,timestamptz,timestamptz)
  to authenticated;

create function public.set_cribwise_relocation_programme_status(p_programme_id uuid,p_status text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_organization_id uuid;
begin
  select rp.organization_id into v_organization_id
  from cribwise_business.relocation_programmes rp where rp.id=p_programme_id;
  if v_organization_id is null or not cribwise_business.has_role(
    v_organization_id,array['owner','manager','coordinator'])
    or p_status not in ('draft','open','paused','closed')
    then raise exception 'Programme administration unavailable'; end if;
  update cribwise_business.relocation_programmes
    set status=p_status,updated_at=clock_timestamp()
  where id=p_programme_id;
  return p_programme_id;
end $$;
revoke all on function public.set_cribwise_relocation_programme_status(uuid,text)
  from public,anon,authenticated;
grant execute on function public.set_cribwise_relocation_programme_status(uuid,text)
  to authenticated;

create function public.associate_cribwise_programme_workplace(p_programme_id uuid,p_workplace_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  v_organization_id uuid;
begin
  select rp.organization_id into v_organization_id
  from cribwise_business.relocation_programmes rp where rp.id=p_programme_id;
  if v_organization_id is null or not cribwise_business.has_role(
    v_organization_id,array['owner','manager','coordinator'])
    or not exists(select from cribwise_business.workplaces w
      where w.id=p_workplace_id and w.organization_id=v_organization_id)
    then raise exception 'Programme workplace unavailable'; end if;
  insert into cribwise_business.programme_workplaces(programme_id,workplace_id)
  values(p_programme_id,p_workplace_id)
  on conflict do nothing;
end $$;
revoke all on function public.associate_cribwise_programme_workplace(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.associate_cribwise_programme_workplace(uuid,uuid)
  to authenticated;

create function public.add_cribwise_programme_participant(p_programme_id uuid,p_account_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  v_organization_id uuid;
  active_count integer;
  capacity integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_programme_id::text));
  select rp.organization_id,rp.participant_capacity into v_organization_id,capacity
  from cribwise_business.relocation_programmes rp where rp.id=p_programme_id;
  if v_organization_id is null or not cribwise_business.has_role(
    v_organization_id,array['owner','manager','coordinator'])
    then raise exception 'Programme administration unavailable'; end if;
  if not exists(select from cribwise_commerce.organization_members m
    where m.organization_id=v_organization_id and m.account_id=p_account_id
      and m.status='active' and m.role='participant')
    then raise exception 'Participant membership unavailable'; end if;
  select count(*) into active_count
  from cribwise_business.programme_participants pp
  where pp.programme_id=p_programme_id and pp.status='active';
  if active_count>=capacity and not exists(
    select from cribwise_business.programme_participants pp
    where pp.programme_id=p_programme_id and pp.account_id=p_account_id
      and pp.status='active')
    then raise exception 'Programme capacity exceeded'; end if;
  insert into cribwise_business.programme_participants(programme_id,account_id)
  values(p_programme_id,p_account_id)
  on conflict(programme_id,account_id) do update set
    status='active',updated_at=clock_timestamp();
end $$;
revoke all on function public.add_cribwise_programme_participant(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.add_cribwise_programme_participant(uuid,uuid)
  to authenticated;

create function public.list_cribwise_relocation_programmes(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',rp.id,'name',rp.name,'description',rp.description,'status',rp.status,
    'participantCapacity',rp.participant_capacity,'startsAt',rp.starts_at,'endsAt',rp.ends_at,
    'participantCount',(select count(*)::integer from cribwise_business.programme_participants pp
      where pp.programme_id=rp.id and pp.status='active'),
    'workplaceIds',(select coalesce(jsonb_agg(pw.workplace_id),'[]'::jsonb)
      from cribwise_business.programme_workplaces pw where pw.programme_id=rp.id))
    order by rp.created_at desc,rp.id),'[]'::jsonb)
  from cribwise_business.relocation_programmes rp
  where rp.organization_id=p_organization_id
    and cribwise_business.has_role(p_organization_id,array['owner','billing_admin','manager','coordinator','participant','member'])
$$;
revoke all on function public.list_cribwise_relocation_programmes(uuid)
  from public,anon,authenticated;
grant execute on function public.list_cribwise_relocation_programmes(uuid)
  to authenticated;

commit;
