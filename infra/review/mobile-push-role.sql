begin;
create role kw_push_worker nologin noinherit;
grant usage on schema private to kw_push_worker;
grant execute on function private.mobile_push_targets(uuid) to kw_push_worker;
commit;
