begin;
create function cribwise_admin.jobs(op text,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare result jsonb; target uuid:=(p->>'id')::uuid; job_kind text:=p->>'kind'; changed uuid;
begin
 if op='jobs' then
   select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (
     select * from (
       select id,case when job_type='deliver_notification_email' then 'notification' else 'enrichment' end as kind,
         job_type,status,attempts,max_attempts,failure_code,scheduled_at,updated_at
       from cribwise_jobs.queue
       union all
       select id,'extraction','extract',status,attempts,max_attempts,
         case when error_code in ('timeout','transient','permanent','lease_expired','schema') then error_code
           when error_code is not null then 'other' end,scheduled_at,coalesce(completed_at,started_at,queued_at)
       from kw_community.extraction_jobs
     ) j where (job_kind is null or j.kind=job_kind) and (p->>'status' is null or j.status=p->>'status')
     order by updated_at desc,id limit 25 offset (p->>'offset')::int) x;
   return result;
 end if;
 if job_kind='extraction' then
   perform from kw_community.entries e join kw_community.extraction_jobs j on j.entry_id=e.id
     join kw_community.processing_permissions m on m.entry_id=e.id and m.account=e.author
     where j.id=target and j.source_revision=e.revision and e.state='published' and m.intelligence_permission
       and m.withdrawn_at is null for share of e,m;
   if not found then raise exception 'Source unavailable'; end if;
   update kw_community.extraction_jobs set status='retry',attempts=0,scheduled_at=clock_timestamp(),
     error_code=null,completed_at=null,started_at=null
     where id=target and status='failed' returning id into changed;
 elsif job_kind in ('enrichment','notification') then
   update cribwise_jobs.queue q set status='retry',attempts=0,scheduled_at=clock_timestamp(),
     failure_code=null,updated_at=clock_timestamp()
     where id=target and status='failed'
       and ((job_kind='enrichment' and notification_delivery_id is null)
         or (job_kind='notification' and exists(select from cribwise_monitoring.email_deliveries d
           where d.id=q.notification_delivery_id and d.state='queued')))
     returning id into changed;
 end if;
 if changed is null or exists(select from cribwise_admin.events where operation='retry' and events.target=changed
   and occurred_at>clock_timestamp()-interval '1 hour') then raise exception 'Retry unavailable'; end if;
 perform cribwise_admin.log_action(op,changed,p->>'ticket',job_kind);
 return jsonb_build_object('retry',changed);
end $$;
revoke all on all functions in schema cribwise_admin from public,anon,authenticated,service_role;
commit;
