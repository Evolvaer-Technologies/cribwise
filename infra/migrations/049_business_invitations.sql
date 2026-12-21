begin;

create extension if not exists pgcrypto with schema public;

create table cribwise_business.employee_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references cribwise_commerce.organizations(id) on delete cascade,
  email text not null check(email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  role text not null check(role in ('manager','coordinator','participant','member')),
  programme_id uuid references cribwise_business.relocation_programmes(id) on delete set null,
  token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
  invited_by uuid not null references auth.users(id) on delete cascade,
  accepted_account_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check(status in ('pending','accepted','revoked','expired')),
  expires_at timestamptz not null check(expires_at>clock_timestamp()),
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check((status='accepted')=(accepted_at is not null)),
  check((status='revoked')=(revoked_at is not null))
);
create index business_invitations_org on cribwise_business.employee_invitations(organization_id,status,expires_at);
create index business_invitations_email on cribwise_business.employee_invitations(lower(email),status);

alter table cribwise_business.employee_invitations enable row level security;
revoke all on cribwise_business.employee_invitations
  from public,anon,authenticated,service_role;

create function public.create_cribwise_employee_invitation(
  p_organization_id uuid,p_email text,p_role text,p_programme_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid:=(select auth.uid());
  result cribwise_business.employee_invitations;
  token text;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if not cribwise_business.has_role(p_organization_id,array['owner','manager','coordinator'])
    or p_role not in ('manager','coordinator','participant','member')
    or p_email is null
    or p_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    then raise exception 'Invitation unavailable'; end if;
  if p_role='manager' and not cribwise_business.has_role(p_organization_id,array['owner','manager'])
    then raise exception 'Manager invitation unavailable'; end if;
  if p_programme_id is not null and not exists(
    select from cribwise_business.relocation_programmes rp
    where rp.id=p_programme_id and rp.organization_id=p_organization_id)
    then raise exception 'Programme invitation unavailable'; end if;
  token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  insert into cribwise_business.employee_invitations(
    organization_id,email,role,programme_id,token_hash,invited_by,expires_at)
  values(p_organization_id,lower(btrim(p_email)),p_role,p_programme_id,
    pg_catalog.encode(public.digest(token,'sha256'),'hex'),who,clock_timestamp()+interval '7 days')
  returning * into result;
  return jsonb_build_object('invitationId',result.id,'token',token,'expiresAt',result.expires_at);
end $$;
revoke all on function public.create_cribwise_employee_invitation(uuid,text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.create_cribwise_employee_invitation(uuid,text,text,uuid)
  to authenticated;

create function public.revoke_cribwise_employee_invitation(p_invitation_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  organization_id uuid;
begin
  select i.organization_id into organization_id
  from cribwise_business.employee_invitations i where i.id=p_invitation_id;
  if organization_id is null or not cribwise_business.has_role(
    organization_id,array['owner','manager','coordinator'])
    then raise exception 'Invitation unavailable'; end if;
  update cribwise_business.employee_invitations
  set status='revoked',revoked_at=clock_timestamp(),updated_at=clock_timestamp()
  where id=p_invitation_id and status='pending';
  return found;
end $$;
revoke all on function public.revoke_cribwise_employee_invitation(uuid)
  from public,anon,authenticated;
grant execute on function public.revoke_cribwise_employee_invitation(uuid)
  to authenticated;

create function public.accept_cribwise_employee_invitation(p_token text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  who uuid:=(select auth.uid());
  account_email text;
  invitation cribwise_business.employee_invitations;
begin
  if who is null or p_token is null or p_token !~ '^[0-9a-f]{64}$'
    then raise exception 'Sign in required'; end if;
  select lower(coalesce(u.email,'')) into account_email
  from auth.users u where u.id=who;
  select * into invitation
  from cribwise_business.employee_invitations i
  where i.token_hash=pg_catalog.encode(public.digest(p_token,'sha256'),'hex')
  for update;
  if not found or invitation.status<> 'pending'
    or invitation.expires_at<=clock_timestamp() or invitation.email<>account_email
    then raise exception 'Invitation unavailable or expired'; end if;
  insert into cribwise_commerce.organization_members(
    organization_id,account_id,role,status)
  values(invitation.organization_id,who,invitation.role,'active')
  on conflict(organization_id,account_id) do update set
    role=excluded.role,status='active',updated_at=clock_timestamp();
  update cribwise_business.employee_invitations
  set status='accepted',accepted_account_id=who,accepted_at=clock_timestamp(),updated_at=clock_timestamp()
  where id=invitation.id;
  if invitation.programme_id is not null then
    insert into cribwise_business.programme_participants(programme_id,account_id,status)
    values(invitation.programme_id,who,'active')
    on conflict(programme_id,account_id) do update set status='active',updated_at=clock_timestamp();
  end if;
  return invitation.organization_id;
end $$;
revoke all on function public.accept_cribwise_employee_invitation(text)
  from public,anon,authenticated;
grant execute on function public.accept_cribwise_employee_invitation(text)
  to authenticated;

commit;
