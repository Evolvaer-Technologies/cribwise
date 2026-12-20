-- Opt in only after reviewing outstanding requests. Requires pg_cron and migration 032.
begin;
do $$
begin
  if position('interval ''24 hours''' in pg_get_functiondef(
    'private.process_cribwise_account_deletions(integer)'::regprocedure
  )) = 0 then
    raise exception 'Apply migration 032 before scheduling account deletion';
  end if;
end;
$$;

select cron.schedule(
  'cribwise-account-deletions',
  '17 * * * *',
  'set local role service_role; select cardinality(private.process_cribwise_account_deletions(10));'
);
commit;
