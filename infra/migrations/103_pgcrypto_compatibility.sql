begin;

-- 049 installs pgcrypto in public only on fresh databases. Keep the managed
-- extension in place and bind the two signatures used by existing definer RPCs.
do $migration$
declare
  installed_schema name;
begin
  select n.nspname into strict installed_schema
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  if installed_schema = 'public' then
    return;
  elsif installed_schema <> 'extensions' then
    raise exception 'Unsupported pgcrypto schema: %', installed_schema;
  end if;

  -- CREATE without REPLACE fails closed on conflicting public functions.
  create function public.digest(text, text) returns bytea
    language sql immutable strict security invoker set search_path = ''
    return extensions.digest($1, $2);

  create function public.gen_random_bytes(integer) returns bytea
    language sql volatile strict security invoker set search_path = ''
    return extensions.gen_random_bytes($1);

  revoke all on function public.digest(text, text), public.gen_random_bytes(integer)
    from public, anon, authenticated, service_role;
end
$migration$;

commit;
