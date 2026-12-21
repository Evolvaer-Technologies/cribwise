-- Restricted operator report. Count issued referral codes, not visits or unique customers.
with earnings as (
 select r.offer_id,count(distinct r.id) as referrals,
   count(*) filter(where l.kind='conversion') as conversions,
   count(*) filter(where l.kind='reversal') as reversals,
   coalesce(sum(l.amount_pence),0) as net_commission_pence
 from cribwise_partners.referrals r left join cribwise_partners.ledger l on r.id=l.referral_id
 group by r.offer_id
), quality as (
 select offer_id,round(100*avg(relevant::int),1) as relevant_percent,
   case when count(satisfaction)>=10 then round(avg(satisfaction),1) end as satisfaction,
   round(100*avg(perceived_conflict::int),1) as conflict_percent
 from cribwise_partners.feedback where reported_at>now()-interval '90 days' group by offer_id having count(*)>=10
)
select p.name,p.status,o.id,o.version,o.service,o.withdrawn_at,
 coalesce(e.referrals,0) as referrals,coalesce(e.conversions,0) as conversions,coalesce(e.reversals,0) as reversals,
 round(100.0*e.conversions/nullif(e.referrals,0),1) as conversion_percent,coalesce(e.net_commission_pence,0) as net_commission_pence,
 q.relevant_percent,q.satisfaction,q.conflict_percent,
 case when p.status='suspended' or o.withdrawn_at is not null then 'inactive'
   when exists(select from cribwise_partners.offers newer where newer.partner_id=o.partner_id
     and newer.service=o.service and newer.version>o.version and newer.starts_at<=now()) then 'superseded'
   when p.status<>'approved' or p.review_expires<=now() or o.ends_at<=now() or o.starts_at>now() then 'unavailable'
   when q.satisfaction<3 or q.conflict_percent>=20 or (e.conversions>=10 and e.reversals*5>=e.conversions)
     then 'review' when q.satisfaction is null then 'insufficient feedback' else 'monitor' end as quality
from cribwise_partners.offers o join cribwise_partners.partners p on p.id=o.partner_id
left join earnings e on e.offer_id=o.id left join quality q on q.offer_id=o.id order by p.name,o.version;

-- Reconcile the latest cumulative statement per opaque order against signed events.
with expected as (
 select partner_id,order_id,sum(amount_pence) as expected_pence from cribwise_partners.ledger
 group by partner_id,order_id
)
select partner_id,order_id,expected_pence,s.net_pence as reported_pence,s.statement_at,
 case when expected_pence is null then 'unknown order' when s.net_pence is null then 'missing statement'
   else 'amount mismatch' end as discrepancy
from expected full join cribwise_partners.statements s using(partner_id,order_id)
where expected_pence is distinct from s.net_pence;
