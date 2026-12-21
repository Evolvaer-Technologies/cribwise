begin;

create function cribwise_business.guard_membership() returns trigger language plpgsql set search_path='' as $$
declare actor text:=cribwise_business.member_role(auth.uid(),old.organization_id);
begin
  if auth.uid() is not null and old.role in ('owner','billing_admin')
    and (old.role,old.status) is distinct from (new.role,new.status)
    and actor is distinct from 'owner' then raise exception 'Protected membership'; end if;
  if old.role='owner' and old.account_id=auth.uid() and (new.status<>'active' or new.role<>'owner')
    then raise exception 'Protected membership'; end if;
  if new.status='revoked' then
    delete from cribwise_business.shared_progress m using cribwise_business.relocation_programmes p
      where p.id=m.programme_id and p.organization_id=new.organization_id and m.account_id=new.account_id;
    update cribwise_commerce.entitlement_grants g set revoked_at=now()
      from cribwise_business.sponsored_entitlements s where g.id=s.grant_id and g.revoked_at is null
        and s.organization_id=new.organization_id and s.account_id=new.account_id;
  end if;
  return new;
end $$;
revoke all on function cribwise_business.guard_membership() from public;
create trigger guard_membership before update on cribwise_commerce.organization_members
 for each row execute function cribwise_business.guard_membership();

create or replace function public.list_cribwise_business_workplaces(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',w.id,'name',w.name,'addressText',w.address_text,'postcode',w.postcode,
    'countryCode',w.country_code,'timezone',w.timezone,'active',w.active,
    'shifts',coalesce((select jsonb_agg(jsonb_build_object(
      'id',s.id,'name',s.name,'daysOfWeek',s.days_of_week,
      'startTime',s.start_time,'endTime',s.end_time,'timezone',s.timezone,'active',s.active)
      order by s.name,s.id)
      from cribwise_business.workplace_shifts s
      where s.workplace_id=w.id),'[]'::jsonb))
    order by w.name,w.id),'[]'::jsonb)
  from cribwise_business.workplaces w
  where w.organization_id=p_organization_id
    and (cribwise_business.has_role(p_organization_id,array['owner','manager','coordinator']) or exists(select from cribwise_business.programme_workplaces pw
      join cribwise_business.relocation_programmes rp on rp.id=pw.programme_id
      where pw.workplace_id=w.id and rp.organization_id=w.organization_id
        and cribwise_business.participates(rp.id,auth.uid())))
$$;
create or replace function public.list_cribwise_relocation_programmes(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',rp.id,'name',rp.name,'description',rp.description,'status',rp.status,
    'participantCapacity',rp.participant_capacity,'startsAt',rp.starts_at,'endsAt',rp.ends_at,
    'participantCount',(select case when count(*)>=10 then count(*)::integer end from cribwise_business.programme_participants pp
      where pp.programme_id=rp.id and pp.status='active'),
    'workplaceIds',(select coalesce(jsonb_agg(pw.workplace_id),'[]'::jsonb)
      from cribwise_business.programme_workplaces pw where pw.programme_id=rp.id))
    order by rp.created_at desc,rp.id),'[]'::jsonb)
  from cribwise_business.relocation_programmes rp
  where rp.organization_id=p_organization_id
    and (cribwise_business.has_role(p_organization_id,array['owner','manager','coordinator']) or cribwise_business.participates(rp.id,auth.uid()))
$$;
-- Billing administrators cannot use membership management to grant themselves programme access.
create function cribwise_business.guard_billing_role() returns trigger language plpgsql set search_path='' as $$
begin
  if cribwise_business.member_role(auth.uid(),new.organization_id)='billing_admin'
    then raise exception 'Owner approval required'; end if;
  return new;
end $$;
revoke all on function cribwise_business.guard_billing_role() from public;
create trigger guard_billing_role before insert or update on cribwise_commerce.organization_members
 for each row execute function cribwise_business.guard_billing_role();

commit;
