begin;
create function public.cribwise_admin_matches(p_mode text,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_mode is null or p_mode not in ('queue','merge') or p_offset is null or p_offset not between 0 and 10000
   then raise exception 'Invalid queue'; end if;
 perform cribwise_admin.authorize(case when p_mode='queue' then 'review' else 'reverse' end);
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
   select h.request_id,h.alias_id,h.canonical_id,h.level,h.evidence_id,h.evidence_revision,h.recorded_at,
     case when h.reason in ('ambiguous','conflict') then h.reason else 'review' end as reason,
     e.verification,e.valid_until
   from private.cribwise_merge_history h join public.cribwise_property_scopes s on s.id=h.scope_id
   join public.cribwise_evidence_records e on e.id=h.evidence_id and e.revision=h.evidence_revision
   where h.operation=p_mode and s.visibility='public'
     and not exists(select from private.cribwise_merge_events n where n.previous_request=h.request_id)
   order by h.recorded_at,h.request_id limit 25 offset p_offset) x;
 insert into cribwise_admin.events(actor,operation) values(auth.uid(),'matches.'||p_mode);
 return result;
end $$;

create function public.cribwise_admin_match(p_action text,p_ticket text,p_previous uuid default null,
 p_alias uuid default null,p_canonical uuid default null,p_evidence uuid default null,p_revision integer default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare op text; result uuid; scope uuid;
begin
 if p_ticket is null or p_ticket !~ '^[A-Z]{2,8}-[0-9]{1,12}$' then raise exception 'Ticket required'; end if;
 if p_action in ('ambiguous','conflict') then
   perform cribwise_admin.authorize('review');
   op:='queue';
   if p_previous is not null then raise exception 'Unexpected request'; end if;
 elsif p_action in ('reject','merge','reverse') then
   perform cribwise_admin.authorize(case when p_action='reject' then 'review' else p_action end);
   op:=p_action;
   select h.alias_id,h.canonical_id,h.evidence_id,h.evidence_revision into strict p_alias,p_canonical,p_evidence,p_revision
     from private.cribwise_merge_history h join public.cribwise_property_scopes s on s.id=h.scope_id
     where h.request_id=p_previous and s.visibility='public';
 else raise insufficient_privilege; end if;
 select s.id into scope from public.cribwise_property_scopes s join public.cribwise_properties a on a.scope_id=s.id
   join public.cribwise_properties b on b.scope_id=s.id
   join public.cribwise_evidence_records e on e.scope_id=s.id and e.property_id in (a.id,b.id)
   where s.visibility='public' and a.id=p_alias and b.id=p_canonical and e.id=p_evidence and e.revision=p_revision
   for update of s;
 if not found then raise exception 'Match unavailable'; end if;
 result:=private.cribwise_review_duplicate(gen_random_uuid(),op,p_alias,p_canonical,p_evidence,p_revision,p_action,p_previous);
 insert into cribwise_admin.events(actor,operation,target,reference,revision,ticket)
   values(auth.uid(),'match.'||p_action,p_alias,result,p_revision,p_ticket);
 return result;
end $$;
revoke all on function public.cribwise_admin_matches(text,integer),public.cribwise_admin_match(text,text,uuid,uuid,uuid,uuid,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.cribwise_admin_matches(text,integer),public.cribwise_admin_match(text,text,uuid,uuid,uuid,uuid,integer)
 to authenticated;
commit;
