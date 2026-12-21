begin;

create table cribwise_business.report_releases(
 programme_id uuid primary key references cribwise_business.relocation_programmes on delete cascade,
 indicators jsonb not null, released_at timestamptz not null default now()
);
alter table cribwise_business.report_releases enable row level security;
revoke all on cribwise_business.report_releases from public,anon,authenticated,service_role;

create function public.cribwise_relocation_report(p_programme uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p cribwise_business.relocation_programmes;
begin
  select * into p from cribwise_business.relocation_programmes where id=p_programme;
  if not found or not cribwise_business.has_role(p.organization_id,array['owner','manager','coordinator'])
    then raise exception 'Report unavailable'; end if;
  insert into cribwise_business.audit_events(organization_id,actor_id,event)
    values(p.organization_id,auth.uid(),'report.read');
  return jsonb_build_object('programme',p.name,'status',p.status,
    'activeWorkplaces',(select count(*) from cribwise_business.programme_workplaces pw
      join cribwise_business.workplaces w on w.id=pw.workplace_id and w.active
      where pw.programme_id=p.id and w.organization_id=p.organization_id),
    'pilot',(select indicators from cribwise_business.report_releases where programme_id=p.id));
end $$;
revoke all on function public.cribwise_relocation_report(uuid) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_relocation_report(uuid) to authenticated;

commit;
