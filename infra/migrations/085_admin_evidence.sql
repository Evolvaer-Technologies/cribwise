begin;
create function public.cribwise_admin_evidence(p_action text,p_ticket text,p_id uuid,p_revision integer,
 p_value jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare prior public.cribwise_evidence_records; scope uuid; job uuid; next_revision integer; instant timestamptz;
begin
 if p_action is null or p_action not in ('correct','expire','dispute','reprocess') then raise insufficient_privilege; end if;
 perform cribwise_admin.authorize(p_action);
 if p_ticket is null or p_ticket !~ '^[A-Z]{2,8}-[0-9]{1,12}$' then raise exception 'Ticket required'; end if;
 select s.id into scope from public.cribwise_property_scopes s join public.cribwise_evidence_records e on e.scope_id=s.id
   where s.visibility='public' and e.id=p_id and e.revision=p_revision for update of s;
 if not found then raise exception 'Evidence unavailable'; end if;
 select * into strict prior from public.cribwise_evidence_records where id=p_id and scope_id=scope
   order by revision desc limit 1 for update;
 if prior.revision<>p_revision or exists(select from public.cribwise_evidence_records
    where id=p_id and verification='withdrawn') then raise exception 'Evidence unavailable'; end if;
 next_revision:=p_revision;
 if p_action='reprocess' then
   job:=cribwise_jobs.enqueue('recalculate_derived_intelligence',scope,prior.property_id,p_id,'admin-v1.'||p_revision);
 else
   if p_action='correct' and (p_value is null or jsonb_typeof(p_value) not in ('string','number','boolean')
     or length(p_value::text)>256) then raise exception 'Expected bounded scalar'; end if;
   instant:=clock_timestamp();
   next_revision:=prior.revision+1;
   insert into public.cribwise_evidence_records(id,revision,previous_revision,scope_id,property_id,source_id,claim_key,
     original,normalised,observed_at,observation_status,retrieved_at,valid_from,valid_until,target_match,verification,processing_version)
   values(prior.id,next_revision,prior.revision,scope,prior.property_id,prior.source_id,prior.claim_key,
     prior.original,case when p_action='correct' then jsonb_build_object('status','known','value',p_value)
       else prior.normalised end,prior.observed_at,prior.observation_status,prior.retrieved_at,
     case when p_action='expire' then least(prior.valid_from,instant-interval '1 microsecond') else prior.valid_from end,
     case when p_action='expire' then instant else prior.valid_until end,prior.target_match,
     case when p_action='dispute' or (p_action='expire' and prior.verification='disputed') then 'disputed' else 'unverified' end,'admin-v1.'||p_action);
   -- Preserve pinned revisions, but withdraw previous approvals and invalidate dependent summaries.
   delete from private.cribwise_passport_releases where evidence_id=p_id;
   update public.cribwise_derived_intelligence set invalidated_at=greatest(instant,generated_at)
     where scope_id=scope and invalidated_at is null;
 end if;
 insert into cribwise_admin.events(actor,operation,target,reference,revision,ticket)
   values(auth.uid(),'evidence.'||p_action,p_id,job,next_revision,p_ticket);
 return jsonb_build_object('revision',next_revision,'job',job);
end $$;
revoke all on function public.cribwise_admin_evidence(text,text,uuid,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_admin_evidence(text,text,uuid,integer,jsonb) to authenticated;
commit;
