-- Load in a trusted operator session. Preparing statements makes no data changes.
-- Each action returns the affected ID. No returned row means the action was not applied.
prepare register_partner(text,text) as
 insert into cribwise_partners.partners(name,host) values(btrim($1),lower(btrim($2))) returning id;
prepare approve_partner(uuid,text,timestamptz) as
 update cribwise_partners.partners set status='approved',review_reference=$2,review_expires=$3
 where id=$1 and $3>now() returning id;
prepare suspend_partner(uuid) as
 update cribwise_partners.partners set status='suspended' where id=$1 returning id;

-- Partner, category, version, title, path, contexts, start, end, fixed GBP pence, approval record.
prepare publish_service(uuid,text,integer,text,text,text[],timestamptz,timestamptz,integer,text) as
 insert into cribwise_partners.offers(partner_id,service,version,title,path,contexts,
   starts_at,ends_at,commission_pence,review_reference)
 select $1,$2,$3,$4,$5,$6,$7,$8,$9,$10 from cribwise_partners.partners
 where id=$1 and status='approved' and review_expires>now() and review_expires>=$8
   and not exists(select from cribwise_partners.offers where partner_id=$1 and service=$2 and version>=$3)
 returning id;
prepare withdraw_service(uuid) as
 update cribwise_partners.offers set withdrawn_at=clock_timestamp()
 where id=$1 and withdrawn_at is null returning id;

-- Latest cumulative net commission per order. Older statements cannot overwrite newer ones.
prepare import_commission(uuid,uuid,integer,timestamptz) as
 insert into cribwise_partners.statements as s(partner_id,order_id,net_pence,statement_at)
 values($1,$2,$3,$4)
 on conflict(partner_id,order_id) do update set net_pence=excluded.net_pence,statement_at=excluded.statement_at
 where s.statement_at<excluded.statement_at returning order_id;
