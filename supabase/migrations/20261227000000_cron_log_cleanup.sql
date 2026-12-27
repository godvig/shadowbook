-- After the match: stop the broadcast sync job for good, and keep pg_cron's run log from growing again.
-- Run it in the SQL Editor. It can be run more than once.
--
-- pg_cron writes a row to cron.job_run_details for every run and never removes one. match-sync ran every 30 seconds,
-- also after the sync was turned off, and by 27 December 2026 the log held about 200 MB of the database's 212.

-- 1. match-sync, if it is still there. Unscheduling a job that does not exist is an error, so only an existing one.
select cron.unschedule(jobid) from cron.job where jobname = 'match-sync';

-- 2. Every day at 02:43 UTC, remove log rows older than seven days, as Supabase's Cron docs recommend
--    (https://supabase.com/docs/guides/cron/quickstart, "Clean up job run history").
--    Scheduling a name that already exists replaces that job, so running this file again makes no second job.
select cron.schedule(
  'cron-log-cleanup',
  '43 2 * * *',
  $$ delete from cron.job_run_details where end_time < now() - interval '7 days'; $$
);

-- To check afterwards:
--   select jobname, schedule, active from cron.job order by jobname;
--     → cron-log-cleanup and remove-inactive-players, and no match-sync.
--   select jobid, status, start_time from cron.job_run_details order by start_time desc limit 10;
