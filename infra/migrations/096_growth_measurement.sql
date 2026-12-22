begin;
alter table cribwise_admin.permissions drop constraint permissions_capability_check;
alter table cribwise_admin.permissions add constraint permissions_capability_check check(capability in
 ('dashboard','support','catalogue','review','merge','reverse','evidence','correct','expire','dispute','reprocess','audit',
 'moderation','appeals','jobs','retry','providers','ai','billing','entitlements','organisations','partners','flags','privacy','analytics'));

create function public.cribwise_growth_summary() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if cribwise_admin.authorize('analytics')<>'live' or not exists(select from cribwise_growth.settings where enabled)
   then raise insufficient_privilege; end if;
 with people as (
   select * from cribwise_growth.participants where consented>now()-interval '180 days'
 ), activity as (
   select e.* from cribwise_growth.events e join people using(subject) where recorded_at>=now()-interval '30 days'
 ), first_seen as (
   select subject,min(recorded_at) as first_at from cribwise_growth.events join people using(subject) group by subject
 ), metrics as (
   select 'Acquisition' as section,p.channel as metric,p.subject from people p join first_seen f using(subject)
     where f.first_at>=now()-interval '30 days'
   union all select 'Activation','First save or comparison within 7 days',e.subject
     from cribwise_growth.events e join first_seen f using(subject) where e.name in ('save','compare')
       and f.first_at>=now()-interval '37 days' and f.first_at<=now()-interval '7 days'
       and e.recorded_at<f.first_at+interval '7 days'
   union all select 'Activation','Eligible new participants',subject from first_seen
     where first_at>=now()-interval '37 days' and first_at<=now()-interval '7 days'
   union all select 'Engagement',name,subject from activity where name in ('view','compare','save','tool_opened')
   union all select 'Decision outcomes',name,subject from activity where name in ('shortlisted','chosen','undecided')
   union all select 'Retention','Eligible for week 2',subject from first_seen
     where first_at between now()-interval '44 days' and now()-interval '14 days'
   union all select 'Retention','Returned in week 2',f.subject from first_seen f join cribwise_growth.events e using(subject)
     where f.first_at between now()-interval '44 days' and now()-interval '14 days'
       and e.recorded_at>=f.first_at+interval '7 days' and e.recorded_at<f.first_at+interval '14 days'
 ), summary as (
   select section,metric,count(distinct subject) as participants from metrics group by section,metric
     having count(distinct subject)>=10
 ), commercial as (
   select b.currency,count(distinct p.subject) as buyers,sum(b.amount_minor-b.refunded_minor) as net_minor
   from cribwise_commerce.purchases b join people p on p.account=b.account_id
   join cribwise_growth.live_prices l on l.price=b.price_id
   where b.created_at>=greatest(p.consented,now()-interval '30 days') and b.status in ('paid','partially_refunded','refunded')
   group by b.currency having count(distinct p.subject)>=10
 ), arms as (
   select a.variant,count(*) as exposed,
     count(*) filter(where outcomes.opened) as opened,count(*) filter(where outcomes.undecided) as undecided
   from cribwise_growth.assignments a join people p using(subject)
   cross join lateral (select bool_or(e.name='tool_opened') as opened,bool_or(e.name='undecided') as undecided
     from cribwise_growth.events e where e.subject=a.subject and e.recorded_at>=a.exposed_at
       and e.recorded_at<a.exposed_at+interval '7 days') outcomes
   where a.exposed_at<=now()-interval '7 days' and p.experiments group by a.variant having count(*)>=10
 ), evaluation as (
   select variant,exposed,round(opened*100.0/exposed,1) as opens_pct,round(undecided*100.0/exposed,1) as undecided_pct
     from arms where (select count(*) from arms)=2
 ), responses as (
   select context,rating,count(distinct account) as contributors from cribwise_growth.feedback
     where submitted_at>=now()-interval '30 days' group by context,rating having count(distinct account)>=10
 )
 select jsonb_build_object('metrics',coalesce((select jsonb_agg(to_jsonb(m) order by section,metric) from summary m),'[]'),
   'commercial',coalesce((select jsonb_agg(to_jsonb(c)) from commercial c),'[]'),
   'feedback',coalesce((select jsonb_agg(to_jsonb(r)) from responses r),'[]'),
   'experiment',(select to_jsonb(x) from cribwise_growth.experiments x),
   'evaluation',coalesce((select jsonb_agg(to_jsonb(v)) from evaluation v),'[]')) into result;
 perform cribwise_admin.log_action('growth_summary',null,null,'read');
 return result;
end $$;
revoke all on function public.cribwise_growth_summary() from public,anon,authenticated,service_role;
grant execute on function public.cribwise_growth_summary() to authenticated;
create function cribwise_growth.purge() returns void language sql security definer set search_path='' as $$
 delete from cribwise_growth.invites where expires<=now();
 delete from cribwise_growth.participants where consented<=now()-interval '180 days';
 delete from cribwise_growth.feedback where submitted_at<=now()-interval '180 days';
$$;
revoke all on function cribwise_growth.purge() from public,anon,authenticated,service_role;
commit;
