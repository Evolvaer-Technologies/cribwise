-- Operator-only provisioning. Execute after 098 with a trusted role administrator.
-- Fail on conflicting names rather than adopting previously privileged roles.
begin;
create role kw_api_rpc nologin noinherit;
create role kw_payment_rpc nologin noinherit;
create role kw_partner_rpc nologin noinherit;
create role kw_extraction_worker nologin noinherit;
create role kw_enrichment_worker nologin noinherit;
create role kw_deletion_worker nologin noinherit;
grant usage on schema public to kw_api_rpc,kw_payment_rpc,kw_partner_rpc;
grant execute on function public.begin_cribwise_api_request(text,uuid,uuid,uuid,integer),
 public.begin_cribwise_product_request(text,text,uuid,uuid,uuid,integer),
 public.finish_cribwise_api_request(uuid,boolean),public.record_cribwise_api_health(boolean,text,integer,integer),
 public.admit_cribwise_sandbox(text,uuid) to kw_api_rpc;
grant execute on function public.apply_cribwise_payment_webhook(text,text,text,timestamptz,jsonb) to kw_payment_rpc;
grant execute on function public.record_cribwise_partner_event(uuid,uuid,uuid,text,text) to kw_partner_rpc;
grant kw_api_rpc,kw_payment_rpc,kw_partner_rpc to authenticator;
grant usage on schema kw_community to kw_extraction_worker;
grant execute on function kw_community.claim_extractions(integer),
 kw_community.settle_extraction(uuid,uuid,text,text,jsonb,text) to kw_extraction_worker;
grant usage on schema cribwise_jobs to kw_enrichment_worker;
grant execute on function cribwise_jobs.claim(text[],integer),cribwise_jobs.settle(uuid,uuid,text) to kw_enrichment_worker;
grant usage on schema private to kw_deletion_worker;
grant execute on function private.process_cribwise_account_deletions(integer) to kw_deletion_worker;
commit;
