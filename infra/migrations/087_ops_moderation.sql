begin;
-- Only a specific hidden revision can be restored on appeal.
create table cribwise_admin.restrictions(
 report uuid primary key references kw_community.reports on delete cascade,
 entry uuid not null references kw_community.entries on delete cascade,
 revision integer not null, decided_by uuid not null,
 unique(entry,revision)
);
alter table cribwise_admin.restrictions enable row level security;
revoke all on cribwise_admin.restrictions from public,anon,authenticated,service_role;

create function cribwise_admin.guard_report() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select from cribwise_admin.restrictions where report=old.id) and
   (new.status='pending' or new.resolution is distinct from old.resolution or
    new.assigned_moderator is distinct from old.assigned_moderator) then raise exception 'Decision recorded'; end if;
 return new;
end $$;
create trigger protect_report before update on kw_community.reports for each row execute function cribwise_admin.guard_report();

create function cribwise_admin.moderate(op text,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare r kw_community.reports; e kw_community.entries; a kw_community.appeals; result jsonb;
 choice text:=p->>'decision'; decision_reason text:=btrim(p->>'reason'); who uuid:=auth.uid();
begin
 if op in ('reports','appeals') then
   select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
     select r1.id,r1.category,r1.reason,r1.created_at,e1.body,e1.revision,r1.resolution,a1.reason as appeal
     from kw_community.reports r1 join kw_community.entries e1 on e1.id=r1.entry_id
     left join cribwise_admin.restrictions h on h.report=r1.id
     left join kw_community.appeals a1 on a1.report_id=r1.id and a1.status='pending'
     where e1.group_id is null and who not in (r1.reporter,e1.author)
       and ((op='reports' and r1.status in ('pending','reviewing') and e1.state='published')
         or (op='appeals' and r1.status='appealed' and h.decided_by<>who and a1.appellant=e1.author
           and e1.state='hidden' and h.revision=e1.revision))
       and (p->>'category' is null or r1.category=p->>'category')
     order by r1.created_at,r1.id limit 25 offset (p->>'offset')::integer) x;
   return result;
 end if;
 select * into strict r from kw_community.reports where id=(p->>'id')::uuid for update;
 select * into strict e from kw_community.entries where id=r.entry_id and group_id is null for update;
 if who in (r.reporter,e.author) or decision_reason is null or length(decision_reason) not between 5 and 600
   or e.revision is distinct from (p->>'revision')::integer or choice is null then raise exception 'Review unavailable'; end if;
 if op='moderate' then
   if choice not in ('hide','dismiss') or e.state<>'published' or r.status not in ('pending','reviewing')
      or exists(select from kw_community.appeals where report_id=r.id)
      then raise exception 'Review unavailable'; end if;
   update kw_community.reports set status=case choice when 'hide' then 'actioned' else 'dismissed' end,
     assigned_moderator=who,resolved_at=clock_timestamp(),resolution=decision_reason where id=r.id;
   if choice='hide' then
     insert into cribwise_admin.restrictions values(r.id,e.id,e.revision+1,who);
     update kw_community.extraction_jobs set status='cancelled',lease_token=null,lease_until=null,completed_at=now()
       where entry_id=e.id and status in ('queued','running','retry');
   end if;
 else
   if choice not in ('restore','uphold') or r.status<>'appealed' or e.state<>'hidden'
    or not exists(select from cribwise_admin.restrictions where report=r.id and entry=e.id
       and revision=e.revision and decided_by<>who) then raise exception 'Independent review required'; end if;
   select * into strict a from kw_community.appeals where report_id=r.id and status='pending' and appellant=e.author for update;
   update kw_community.appeals set status=case choice when 'restore' then 'accepted' else 'rejected' end,
     reviewer=who,decision=decision_reason,reviewed_at=clock_timestamp() where id=a.id;
   update kw_community.reports set status=case choice when 'restore' then 'dismissed' else 'actioned' end where id=r.id;
 end if;
 if choice in ('hide','restore') then
   insert into kw_community.history values(e.id,e.revision,e.body,e.state,e.updated_at);
   insert into kw_community.moderation(entry_id,revision,actor,action) values(e.id,e.revision+1,who,choice);
   update kw_community.entries set revision=e.revision+1,updated_at=clock_timestamp(),
     state=case choice when 'hide' then 'hidden' else 'published' end where id=e.id;
 end if;
 perform cribwise_admin.log_action(op,r.id,p->>'ticket',choice,e.revision);
 return jsonb_build_object('decision',choice);
end $$;

create function public.cribwise_contributor_notices() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
   select r.id,r.entry_id,r.category,r.resolution,r.resolved_at,a.status as appeal,a.decision,
     (e.state='hidden' and e.revision=h.revision and a.id is null) as can_appeal
   from cribwise_admin.restrictions h join kw_community.entries e on e.id=h.entry
   join kw_community.reports r on r.id=h.report left join kw_community.appeals a on a.report_id=r.id
   where e.author=auth.uid() and e.group_id is null order by r.resolved_at desc limit 100) x
$$;
-- The older Reports tab exposed whole report rows including reporter IDs.
alter function public.cribwise_community_read(jsonb) set schema cribwise_admin;
revoke all on function cribwise_admin.cribwise_community_read(jsonb) from public,anon,authenticated,service_role;
create function public.cribwise_community_read(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if p_query->>'tab'='Reports' then raise insufficient_privilege; end if;
 return cribwise_admin.cribwise_community_read(p_query);
end $$;
revoke all on function public.cribwise_community_read(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_community_read(jsonb) to anon,authenticated;

-- Existing community APIs cannot reopen or bypass a managed restriction.
alter function public.cribwise_community_write(jsonb) set schema cribwise_admin;
revoke all on function cribwise_admin.cribwise_community_write(jsonb) from public,anon,authenticated,service_role;
create function public.cribwise_community_write(p_action jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare op text:=p_action->>'op';
begin
 if op='appeal' then
   perform from kw_community.reports r join kw_community.entries e on e.id=r.entry_id
     where r.id=(p_action->>'reportId')::uuid and e.author=auth.uid() and r.status='actioned'
       and e.state='hidden' for update of r;
   if not found then raise exception 'Appeal unavailable'; end if;
 elsif op in ('moderate','restore','hide','remove') then
   if op='moderate' and p_action->>'reportId' is not null then raise exception 'Use report review'; end if;
   perform from kw_community.entries where id=(case when op='moderate' then p_action->>'entryId' else p_action->>'id' end)::uuid for update;
   if exists(select from cribwise_admin.restrictions h join kw_community.entries e on e.id=h.entry
      where e.id=(case when op='moderate' then p_action->>'entryId' else p_action->>'id' end)::uuid
        and e.state='hidden' and e.revision=h.revision) then raise exception 'Use independent review'; end if;
 end if;
 return cribwise_admin.cribwise_community_write(p_action);
end $$;
revoke all on function public.cribwise_contributor_notices(),public.cribwise_community_write(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.cribwise_contributor_notices(),public.cribwise_community_write(jsonb) to authenticated;
revoke all on all functions in schema cribwise_admin from public,anon,authenticated,service_role;
commit;
