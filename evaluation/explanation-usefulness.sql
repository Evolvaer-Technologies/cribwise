-- Aggregate for authorised reviewers. Each account has one latest vote per
-- subject and explanation version. Do not count error reports as ratings.
with latest as (
  select distinct on (user_id,area,topic,target_id,mode,version)
    area,topic,mode,version,reason
  from public.cribwise_explanation_feedback
  where reason in ('useful','not_useful')
  order by user_id,area,topic,target_id,mode,version,created_at desc,id desc
)
select mode,version,area,topic,count(*) as ratings,
  count(*) filter (where reason='useful') as useful,
  round(avg((reason='useful')::int),3) as useful_fraction
from latest
group by mode,version,area,topic
order by version,area,topic,mode;
