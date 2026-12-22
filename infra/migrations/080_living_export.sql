begin;

create function public.export_cribwise_residence(p_home uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare profile jsonb; result jsonb; who uuid:=cribwise_living.actor();
begin
 perform 1 from cribwise_living.members where home=p_home and account=who and removed_at is null for share;
 if not found then raise exception 'Residence unavailable'; end if;
 select h into profile from jsonb_array_elements(public.list_cribwise_residences()) h where h->>'id'=p_home::text;
 result:=jsonb_build_object('version','living-export-v1','residence',profile,'expenses',(
   select coalesce(jsonb_agg(row_item order by row_item->>'due',row_item->>'id'),'[]')
   from (select distinct date_trunc('month',due)::date as period from cribwise_living.expenses
     where home=p_home) months
   cross join lateral jsonb_array_elements(public.list_cribwise_home_expenses(p_home,months.period)) row_item));
 if profile->>'role'='owner' then
   result:=result||jsonb_build_object('journal',public.cribwise_home_journal(p_home),
      'history',public.cribwise_home_history(p_home)-'available'-'plus',
      'choices',public.cribwise_living_choices(p_home,false));
 end if;
 return result;
end $$;
revoke all on function public.export_cribwise_residence(uuid) from public,anon,authenticated,service_role;
grant execute on function public.export_cribwise_residence(uuid) to authenticated;


revoke all on all tables in schema cribwise_living from public,anon,authenticated,service_role;
commit;
