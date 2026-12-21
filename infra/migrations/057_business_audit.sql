begin;
create function cribwise_business.audit_change() returns trigger language plpgsql set search_path='' as $$
declare
  row_data jsonb:=coalesce(to_jsonb(new),to_jsonb(old));
  org uuid:=(row_data->>'organization_id')::uuid;
begin
  if tg_table_name='entitlement_grants' then
    select organization_id into org from cribwise_business.sponsored_entitlements where grant_id=new.id;
  elsif org is null and row_data ? 'programme_id' then
    select organization_id into org from cribwise_business.relocation_programmes where id=(row_data->>'programme_id')::uuid;
  elsif org is null and row_data ? 'workplace_id' then
    select organization_id into org from cribwise_business.workplaces where id=(row_data->>'workplace_id')::uuid;
  end if;
  if exists(select from cribwise_commerce.organizations where id=org) then
    insert into cribwise_business.audit_events(organization_id,actor_id,event)
      values(org,auth.uid(),tg_table_name||'.'||lower(tg_op));
  end if;
  return null;
end $$;
revoke all on function cribwise_business.audit_change() from public;
create trigger audit_change after insert or update or delete on cribwise_business.organization_profiles
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_business.workplaces
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_business.workplace_shifts
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_business.relocation_programmes
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_business.programme_workplaces
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_business.programme_participants
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_business.employee_invitations
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_business.sponsored_entitlements
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_commerce.organization_members
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_commerce.purchases
 for each row execute function cribwise_business.audit_change();
create trigger audit_change after insert or update or delete on cribwise_commerce.subscriptions
 for each row execute function cribwise_business.audit_change();
create trigger audit_revocation after update of revoked_at on cribwise_commerce.entitlement_grants
 for each row execute function cribwise_business.audit_change();

commit;
