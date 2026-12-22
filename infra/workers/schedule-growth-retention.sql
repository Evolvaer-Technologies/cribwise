-- Install once with pg_cron under a trusted scheduler role that can execute purge().
select cron.schedule('cribwise-growth-retention','31 2 * * *','select cribwise_growth.purge()');
