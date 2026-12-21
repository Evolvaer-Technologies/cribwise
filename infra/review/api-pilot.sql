-- Trusted operator report. Review one closed pilot. No individual responses.
select count(*) as respondents,
  round(100*avg(integrated::int),1) as integration_percent,
  percentile_disc(0.5) within group(order by minutes) as median_minutes,
  percentile_disc(0.5) within group(order by monthly_pence) as median_monthly_wtp_pence
from cribwise_api.pilot having count(*)>=10;

-- Observed HTTP reliability, with customer errors counted separately.
select hour_start,sandbox,product,sum(requests) as requests,
  sum(case when status between 400 and 499 then requests else 0 end) as client_errors,
  sum(case when status>=500 then requests else 0 end) as server_errors,
  round(100*coalesce(sum(requests) filter(where status<400),0) /
    nullif(sum(requests) filter(where status<400 or status>=500),0),2) as success_percent,
  round(sum(elapsed_ms)/sum(requests),1) as mean_ms,max(worst_ms) as worst_ms
from cribwise_api.health group by hour_start,sandbox,product order by hour_start desc;

-- Only reconciled client months. Missing cost records do not imply free service.
with settled as (
  select org,period_start,count(*) as requests,sum(units) as units,sum(amount_pence) as overage
  from cribwise_api.meter where state='completed' group by org,period_start
), totals as (
  select period_start,count(*) as priced_clients,sum(requests) as requests,sum(units) as units,
    sum(base_revenue_minor+coalesce(overage,0)) as revenue,
    sum(provider_minor+infrastructure_minor+support_minor) as costs
  from cribwise_api.pilot_costs left join settled using(org,period_start) group by period_start
)
select *, revenue-costs as contribution_pence,
  round(costs/nullif(requests,0),4) as cost_pence_per_request,
  round(100*(revenue-costs)/nullif(revenue,0),2) as margin_percent from totals;
