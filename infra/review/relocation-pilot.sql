-- Trusted pilot review after recruitment closes. No per-employer exports.
-- Each organisation contributes its latest non-binding answer in GBP pence.
select case when count(*)>=10 then
  percentile_disc(0.5) within group(order by gbp_minor)
end as median_willingness_to_pay_gbp_minor
from cribwise_business.pilot_offers;
