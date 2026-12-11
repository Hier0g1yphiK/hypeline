-- Phase 5: web push reminders.

-- Reminders go out at 09:00 in each user's own time zone (IANA name, set by the app).
alter table public.profiles
  add column timezone text not null default 'UTC'
  check (length(timezone) between 1 and 64);

-- Look up a user's notification history quickly.
create index if not exists notifications_sent_user_date_idx on public.notifications_sent (user_id, release_date);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- Hourly: send-notifications works out who is at/after 09:00 locally and due a reminder.
select cron.schedule('send-notifications-hourly', '5 * * * *', $$ select public.invoke_edge_function('send-notifications') $$);
