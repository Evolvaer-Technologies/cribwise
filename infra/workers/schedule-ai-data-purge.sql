-- Opt in only after configuring pg_cron. Requires migration 037.
begin;
do $$
begin
  if to_regprocedure('private.purge_cribwise_ai_data()') is null then
    raise exception 'Apply migration 037 before scheduling AI data retention';
  end if;
  if to_regnamespace('cron') is null or
     to_regprocedure('cron.schedule(text,text,text)') is null then
    raise exception 'Enable the pg_cron extension before scheduling AI data retention';
  end if;
end;
$$;

select cron.schedule(
  'cribwise-ai-data-purge',
  '23 3 * * *',
  'set local role service_role; select private.purge_cribwise_ai_data();'
);
commit;
