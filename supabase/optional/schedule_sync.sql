-- OPTIONAL: run the Torn sync every 15 minutes from Supabase (works on free plans).
-- Vercel's Hobby plan only runs cron jobs once a day, so we let Supabase call the app.
--
-- 1. Database → Extensions: enable "pg_cron" and "pg_net".
-- 2. Replace the two placeholders below, then run this in the SQL editor.
--    APP_URL      e.g. https://your-app.vercel.app   (no trailing slash)
--    CRON_SECRET  the same value as the CRON_SECRET env var in Vercel
-- 3. Check runs with:  select * from cron.job_run_details order by start_time desc limit 10;
-- To remove:           select cron.unschedule('bazaar-flip-sync');

select cron.schedule(
  'bazaar-flip-sync',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'APP_URL/api/cron/sync',
    headers := jsonb_build_object('Authorization', 'Bearer CRON_SECRET', 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);
