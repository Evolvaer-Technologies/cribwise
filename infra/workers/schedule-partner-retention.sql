-- Optional pg_cron installation after migration 070.
begin;
select cron.schedule('kribwise-partner-retention','17 * * * *',
  'set local role service_role; select public.purge_cribwise_partner_data();');
commit;
