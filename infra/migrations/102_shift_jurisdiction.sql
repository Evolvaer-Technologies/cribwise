begin;

create or replace function public.cribwise_shift_occurrence(p_programme uuid,p_shift uuid,p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  r record;
  arrival timestamp;
  departure timestamp;
  a timestamptz;
  d timestamptz;
begin
  select s.*,w.address_text,w.postcode,w.country_code into r
  from cribwise_business.workplace_shifts s
  join cribwise_business.workplaces w on w.id=s.workplace_id and w.active
  join cribwise_business.programme_workplaces pw on pw.workplace_id=w.id
  join cribwise_business.relocation_programmes p on p.id=pw.programme_id and p.organization_id=w.organization_id
  where s.id=p_shift and s.active and p.id=p_programme and p.status='open'
    and cribwise_business.participates(p.id,auth.uid())
    and p_day between current_date and current_date+90
    and s.days_of_week @> jsonb_build_array(extract(isodow from p_day)::int);
  if not found then raise exception 'Shift unavailable'; end if;
  arrival:=p_day+r.start_time;
  departure:=(p_day+(r.end_time<r.start_time)::int)+r.end_time;
  a:=arrival at time zone r.timezone;
  d:=departure at time zone r.timezone;
  -- Reject skipped or repeated local times around clock changes.
  if exists(select from (values(a,arrival),(d,departure)) v(instant,wall)
    where instant at time zone r.timezone<>wall or exists(
      select from generate_series(-120,120,30) n where n<>0
      and (instant+make_interval(mins=>n)) at time zone r.timezone=wall))
    or d<=a then raise exception 'Ambiguous shift'; end if;
  return jsonb_build_object('arriveBy',a,'leaveAfter',d,
    'countryCode',r.country_code,'destination',concat_ws(', ',r.address_text,r.postcode,r.country_code));
end $$;
revoke all on function public.cribwise_shift_occurrence(uuid,uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_shift_occurrence(uuid,uuid,date) to authenticated;

commit;
