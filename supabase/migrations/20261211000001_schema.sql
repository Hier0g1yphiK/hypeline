-- Hypeline core schema.
-- Catalogue tables (games, genres, …) are written only by Edge Functions using the service role.
-- Per-user tables are protected by RLS so each user sees only their own rows.

-- ───────────────────────────── Reference data ─────────────────────────────
create table public.genres (
  id   int primary key,            -- IGDB id
  name text not null,
  slug text not null
);

create table public.themes (
  id   int primary key,
  name text not null,
  slug text not null
);

create table public.platforms (
  id       int primary key,
  name     text not null,
  slug     text not null,
  is_major boolean not null default false  -- PC, PS5, Xbox Series X|S, Switch 2
);

-- ───────────────────────────────── Games ──────────────────────────────────
create type public.date_precision as enum ('day', 'month', 'quarter', 'year', 'tba');

create table public.games (
  id                bigint primary key,           -- IGDB id
  name              text not null,
  slug              text not null,
  summary           text,
  cover_image_id    text,                          -- https://images.igdb.com/igdb/image/upload/t_cover_big/{id}.jpg
  genre_ids         int[] not null default '{}',
  theme_ids         int[] not null default '{}',
  platform_ids      int[] not null default '{}',
  -- Chosen release (EU region, falling back to worldwide, then any region):
  release_date      date,                          -- first day of the period; null when TBA
  date_precision    public.date_precision not null,
  sort_date         date,                          -- LAST day of the period (vague dates sort after exact
                                                   -- ones in the same period); null = TBA, sorts last
  -- Per-platform releases, for per-user platform filtering later:
  -- [{ "platform_id": 167, "release_date": "2027-03-05", "date_precision": "day" }, …]
  platform_releases jsonb not null default '[]',
  developer         text,
  publisher         text,
  video_ids         text[] not null default '{}',  -- YouTube ids
  game_type         text not null,                 -- IGDB game_type name: main_game, remake, remaster, port, …
  game_status       text,                          -- IGDB game_status name (null for most unreleased games)
  hypes             int not null default 0,        -- IGDB games.hypes (pre-release follows)
  follows           int not null default 0,        -- IGDB PopScore "Want to Play" (replaces deprecated games.follows)
  hype_score        numeric(6, 1) not null,        -- see supabase/functions/_shared/hype/score.ts
  igdb_url          text,
  igdb_updated_at   timestamptz,
  first_seen_at     timestamptz not null default now(),
  synced_at         timestamptz not null default now(),
  in_window         boolean not null default true  -- false once released / dropped out of sync scope
);

create index games_sort_date_idx  on public.games (sort_date);
create index games_hype_score_idx on public.games (hype_score desc);
create index games_in_window_idx  on public.games (in_window) where in_window;

-- ─────────────────────── Release date change log ──────────────────────────
create table public.release_date_changes (
  id            bigserial primary key,
  game_id       bigint not null references public.games on delete cascade,
  old_date      date,
  old_precision public.date_precision,
  new_date      date,
  new_precision public.date_precision,
  detected_at   timestamptz not null default now()
);
create index release_date_changes_game_idx on public.release_date_changes (game_id, detected_at desc);

create function public.log_release_date_change() returns trigger
language plpgsql as $$
begin
  if (old.release_date is distinct from new.release_date)
     or (old.date_precision is distinct from new.date_precision) then
    insert into public.release_date_changes (game_id, old_date, old_precision, new_date, new_precision)
    values (new.id, old.release_date, old.date_precision, new.release_date, new.date_precision);
  end if;
  return new;
end $$;

create trigger games_release_date_change
  after update of release_date, date_precision on public.games
  for each row execute function public.log_release_date_change();

-- ─────────────────────────────── Per user ─────────────────────────────────
create table public.profiles (
  id                 uuid primary key references auth.users on delete cascade,
  favorite_genre_ids int[] not null default '{}',
  platform_ids       int[] not null default '{}',   -- empty = all platforms
  hype_tier          text not null default 'notable'
                       check (hype_tier in ('blockbuster', 'notable', 'everything')),
  notify_week_before boolean not null default true,
  notify_day_of      boolean not null default true,
  ics_token          uuid not null default gen_random_uuid(),  -- secret for the .ics feed URL
  onboarded_at       timestamptz,
  created_at         timestamptz not null default now()
);

-- Create an empty profile for every new auth user.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.tracked_games (
  user_id    uuid   not null references auth.users on delete cascade,
  game_id    bigint not null references public.games on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, game_id)
);

create table public.game_overrides (
  user_id uuid   not null references auth.users on delete cascade,
  game_id bigint not null references public.games on delete cascade,
  action  text   not null check (action in ('pin', 'hide')),
  primary key (user_id, game_id)
);

create table public.push_subscriptions (
  id         bigserial primary key,
  user_id    uuid not null references auth.users on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

create table public.notifications_sent (
  user_id      uuid   not null references auth.users on delete cascade,
  game_id      bigint not null references public.games on delete cascade,
  kind         text   not null check (kind in ('week_before', 'day_of')),
  release_date date   not null,   -- part of the key so a delayed game alerts again for its new date
  sent_at      timestamptz not null default now(),
  primary key (user_id, game_id, kind, release_date)
);

-- ─────────────────────────────── Sync runs ────────────────────────────────
create table public.sync_runs (
  id             bigserial primary key,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  games_fetched  int,
  games_upserted int,
  games_retired  int,
  date_changes   int,
  error          text
);

-- ───────────────────────────────── RLS ────────────────────────────────────
alter table public.genres               enable row level security;
alter table public.themes               enable row level security;
alter table public.platforms            enable row level security;
alter table public.games                enable row level security;
alter table public.release_date_changes enable row level security;
alter table public.profiles             enable row level security;
alter table public.tracked_games        enable row level security;
alter table public.game_overrides       enable row level security;
alter table public.push_subscriptions   enable row level security;
alter table public.notifications_sent   enable row level security;
alter table public.sync_runs            enable row level security;  -- no policies: service role only

-- Catalogue: readable by signed-in users; no write policies (service role bypasses RLS).
create policy "catalogue read" on public.genres               for select to authenticated using (true);
create policy "catalogue read" on public.themes               for select to authenticated using (true);
create policy "catalogue read" on public.platforms            for select to authenticated using (true);
create policy "catalogue read" on public.games                for select to authenticated using (true);
create policy "catalogue read" on public.release_date_changes for select to authenticated using (true);

-- Own rows only.
create policy "own profile read"   on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "own profile update" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "own tracked" on public.tracked_games for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "own overrides" on public.game_overrides for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "own push subs" on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "own notifications read" on public.notifications_sent for select to authenticated
  using ((select auth.uid()) = user_id);
-- The Mac app records its locally-fired notifications here so web push doesn't repeat them.
create policy "own notifications insert" on public.notifications_sent for insert to authenticated
  with check ((select auth.uid()) = user_id);
