-- Trusted operator only. Run once at study close after eligibility review.
-- Lock permissions during release so a withdrawal cannot race inclusion.
begin;
lock table cribwise_living_research.permissions,cribwise_living_research.pilot in exclusive mode;
with eligible as (
 select r.category,r.outcome,f.version,
   least(abs(e.actual-f.predicted),1000000) as error_pence,
   case when f.low is not null then (e.actual between f.low and f.high)::int end as covered
 from cribwise_living_research.permissions r
 join cribwise_living.evaluations e on e.id=r.evaluation
 join cribwise_living.forecasts f on f.id=e.forecast and f.home=e.home
 join cribwise_living.homes h on h.id=e.home and h.owner_id=r.account and h.closed_at is null
 where r.verified_at>=r.consented_at and r.verified_at<=now()
   and f.observed_at<e.month::timestamp at time zone 'UTC'
   and e.actual=(select sum(s.amount) from cribwise_living.expenses x
      join cribwise_living.series s on s.id=x.series where x.home=e.home
      and x.due>=e.month and x.due<e.month+interval '1 month')
), cohorts as (
 select category,version,round(avg(error_pence),-2) as capped_mae_pence,
   case when count(covered)>=10 then round(avg(covered)*10)*10 end as scenario_coverage_percent,
   round(avg(outcome),1) as mean_housing_rating
 from eligible group by category,version having count(*)>=10
), pilot as (
 select round(avg(usefulness),1) as usefulness,
   round((percentile_disc(0.5) within group(order by monthly_pence))::numeric,-2) as median_monthly_pence,
   case when count(*) filter(where enrolled_at<=now()-interval '37 days')>=10 then
     round(avg((returned_at is not null)::int) filter(where enrolled_at<=now()-interval '37 days')*10)*10
     end as returned_days_30_to_36_percent
 from cribwise_living_research.pilot having count(*)>=10
)
insert into cribwise_living_research.release(summary)
select jsonb_build_object('cohorts',coalesce((select jsonb_agg(to_jsonb(c)) from cohorts c),'[]'),
  'pilot',(select to_jsonb(p) from pilot p))
on conflict do nothing;
select summary from cribwise_living_research.release;
commit;
