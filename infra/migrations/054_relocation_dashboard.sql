begin;

create table cribwise_business.audit_events(
 id bigint generated always as identity primary key,
 organization_id uuid not null references cribwise_commerce.organizations on delete cascade,
 actor_id uuid references auth.users on delete set null,
 event text not null, occurred_at timestamptz not null default clock_timestamp()
);
alter table cribwise_business.audit_events enable row level security;
revoke all on cribwise_business.audit_events from public,anon,authenticated,service_role;



create function public.cribwise_relocation_dashboard(p_org uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not cribwise_business.has_role(p_org,array['owner','manager','coordinator'])
    then raise exception 'Dashboard unavailable'; end if;
  insert into cribwise_business.audit_events(organization_id,actor_id,event)
    values(p_org,auth.uid(),'dashboard.read');
  return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'status',p.status,
    'workplaces',(select coalesce(jsonb_agg(w.name order by w.name),'[]')
      from cribwise_business.programme_workplaces pw join cribwise_business.workplaces w
      on w.id=pw.workplace_id where pw.programme_id=p.id and w.organization_id=p_org and w.active),
    'shared',(select coalesce(jsonb_agg(jsonb_build_object('account',m.account_id,'stage',m.milestone)),'[]')
      from cribwise_business.shared_progress m where m.programme_id=p.id
      and cribwise_business.participates(p.id,m.account_id))) order by p.id),'[]')
    from cribwise_business.relocation_programmes p where p.organization_id=p_org);
end $$;
revoke all on function public.cribwise_relocation_dashboard(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_relocation_dashboard(uuid) to authenticated;

commit;
