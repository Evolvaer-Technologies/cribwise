-- Run with psql as a trusted database operator. Without parameters, list the queue.
\set ON_ERROR_STOP on
\if :{?report_id}
  \if :{?correction}
    update public.cribwise_explanation_feedback
       set status='corrected', reviewed_at=now(), correction=:'correction'
     where id=:'report_id'::uuid and status in ('pending','reviewed')
       and reason in ('incorrect','unclear','outdated')
     returning id, status, reviewed_at;
  \else
    update public.cribwise_explanation_feedback
       set status=:'decision', reviewed_at=now()
     where id=:'report_id'::uuid and status='pending'
       and :'decision' in ('reviewed','dismissed')
     returning id, status, reviewed_at;
  \endif
\else
  select id, created_at, area, topic, version, mode, reason, note, status
    from public.cribwise_explanation_feedback
   where status in ('pending','reviewed') and reason in ('incorrect','unclear','outdated')
   order by created_at;
\endif
