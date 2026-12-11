-- Daily IGDB sync, scheduled with pg_cron and called over HTTP with pg_net.
--
-- The job reads two Vault secrets. Create them once per project (SQL editor):
--   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   select vault.create_secret('<same value as the CRON_SECRET function secret>', 'cron_secret');
-- Until they exist the job runs but posts to a null URL and does nothing.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.invoke_edge_function(fn text, body jsonb default '{}')
returns bigint
language sql security definer set search_path = '' as $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/' || fn,
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body    := body,
    timeout_milliseconds := 150000
  );
$$;

revoke all on function public.invoke_edge_function(text, jsonb) from public, anon, authenticated;

-- 04:15 UTC daily.
select cron.schedule('sync-games-daily', '15 4 * * *', $$ select public.invoke_edge_function('sync-games') $$);
