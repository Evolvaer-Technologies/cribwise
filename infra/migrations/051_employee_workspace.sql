begin;

create function cribwise_business.participates(pid uuid, who uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select from cribwise_business.programme_participants pp
    join cribwise_business.relocation_programmes p on p.id=pp.programme_id
    where pp.account_id=who and pp.programme_id=pid and pp.status='active'
      and cribwise_business.member_role(who,p.organization_id) is not null)
$$;
revoke all on function cribwise_business.participates(uuid,uuid) from public;

create function public.my_cribwise_relocations()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
    'organizationId',p.organization_id,'status',p.status,'shifts',(
      select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'site',w.name,'name',s.name,
        'days',s.days_of_week,'start',s.start_time,'end',s.end_time,'zone',s.timezone)
        order by w.name,s.name,s.id),'[]') from cribwise_business.programme_workplaces pw
      join cribwise_business.workplaces w on w.id=pw.workplace_id and w.active and w.organization_id=p.organization_id
      join cribwise_business.workplace_shifts s on s.workplace_id=w.id and s.active
      where pw.programme_id=p.id)) order by p.name,p.id),'[]')
  from cribwise_business.relocation_programmes p
  where cribwise_business.participates(p.id,auth.uid())
$$;
revoke all on function public.my_cribwise_relocations() from public,anon,authenticated,service_role;
grant execute on function public.my_cribwise_relocations() to authenticated;

commit;
