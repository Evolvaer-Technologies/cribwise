-- Optional. Only provision after reviewing the mobile billing integration.
begin;
create role kw_store_rpc nologin noinherit;
grant usage on schema public to kw_store_rpc;
grant execute on function public.verify_cribwise_store_access(uuid,timestamptz,timestamptz) to kw_store_rpc;
grant kw_store_rpc to authenticator;
commit;
