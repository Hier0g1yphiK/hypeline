# Hypeline

Tracks the year's big, anticipated video game releases, filtered to your genres. It runs as
an installable web app (PWA) and as a native macOS app (Tauri v2) from one React codebase.

> **Status: phase 1** (IGDB sync, schema, hype scoring). The UI arrives in phase 2.

## How it works

```
IGDB ──(Twitch app token, server-side only)──▶ sync-games Edge Function (daily pg_cron)
                                                     │  normalise · score · filter
                                                     ▼
                                       Supabase Postgres (games, …)
                                                     ▲
                         React app (web PWA + Tauri) reads Supabase only
```

- The IGDB client secret only ever exists in Supabase function secrets and your local `.env`
  (used by scripts). Nothing with a `VITE_` prefix ever holds it.
- Hype scoring lives in [`supabase/functions/_shared/hype/`](supabase/functions/_shared/hype/):
  the knobs are in `config.ts`, the logic in `score.ts`, tests in `score.test.ts`.

## Repository layout

```
supabase/
  migrations/                  schema, RLS, triggers, cron
  functions/
    _shared/                   pure TS shared by Edge Functions, scripts and (soon) the frontend
      hype/config.ts           ← tuning knobs: weights, boosts, tier thresholds, publishers
      hype/score.ts            scoring + visibility rules
      dates.ts                 date precision (day / month / quarter / year / TBA)
      igdb/                    client (rate-limited), lookups, normalise, fetchUpcoming
    sync-games/                daily sync Edge Function
scripts/preview-filter.ts      tuning report straight from IGDB (no DB needed)
```

## 1. IGDB credentials (Twitch)

1. Sign in at <https://dev.twitch.tv/console>. Your Twitch account needs two-factor auth turned on.
2. **Applications → Register Your Application**
   - Name: anything unique, e.g. `hypeline-<you>`
   - OAuth Redirect URLs: `http://localhost`
   - Category: *Application Integration*
   - Client type: **Confidential**
3. Open the app via **Manage**, copy the **Client ID**, then click **New Secret** and copy it.
4. `cp .env.example .env` and fill in `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET`.

## 2. Preview and tune the hype filter (no Supabase needed)

```bash
npm install
```

```bash
npm run preview:filter
```

```bash
npm run preview:filter -- --months 12
```

This writes `reports/preview-<date>.md`: counts per tier, every visible release grouped by
month (vague dates get their own "Q3 2027" / "2027" buckets), TBA games, near misses just
under the threshold, and a check of IGDB lookups that are resolved by name.

To tune, edit `supabase/functions/_shared/hype/config.ts`, then run `npm test` and the preview again.

### The formula

```
interest   = 1.0·ln(1 + hypes) + 0.6·ln(1 + wantToPlay)
boost      = 0.5 (≥2 major platforms)
           + 1.4 (platform-holder publisher: Nintendo, Pokémon Co, Sony, Xbox)
             or 0.6 (other major publisher)
           + 0.3 (has trailer)
penalty    = 0.8 (IGDB "Indie" genre)
hype_score = 10 · (interest + boost − penalty)
```

- `hypes` is IGDB's pre-release follow count. IGDB has deprecated `games.follows`, so the
  second signal is IGDB PopScore's "Want to Play" count (stored in the `follows` column).
- **Tiers:** blockbuster ≥ 80 / notable ≥ 62 (default, ~85 dated releases a year) /
  everything ≥ 52 (~150 a year), calibrated against live IGDB data on 2026-12-11.
  Users pick one with the slider in settings.
- **Always excluded:** DLC, expansions, bundles, mods, episodes, seasons, packs, updates;
  cancelled or rumoured games.
- **Need blockbuster:** remasters, ports, expanded editions.
- **Need blockbuster:** games with no date (TBA).
- **Never shown:** games with IGDB's "Erotic" theme.
- **Per-user overrides:** *pin* always shows a game, *hide* never shows it.

## 3. Supabase setup (hosted, no Docker needed)

1. Create a free project at <https://supabase.com/dashboard>. Note the **project ref**
   (from the URL) and the **database password**.
2. Link and push the schema:
   ```bash
   npx supabase login
   ```
   ```bash
   npx supabase link --project-ref <project-ref>
   ```
   ```bash
   npx supabase db push
   ```
3. Function secrets: `cp supabase/functions/.env.example supabase/functions/.env`, fill in the
   IGDB values, and set `CRON_SECRET` to a random string (e.g. `openssl rand -hex 32`). Then:
   ```bash
   npx supabase secrets set --env-file supabase/functions/.env
   ```
4. Deploy the sync function (bundled server-side, no Docker):
   ```bash
   npx supabase functions deploy sync-games --use-api --no-verify-jwt
   ```
5. Let the daily cron find the function. In the dashboard SQL editor:
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   select vault.create_secret('<your CRON_SECRET>', 'cron_secret');
   ```
6. Run the first sync now instead of waiting for 04:15 UTC:
   ```bash
   curl -X POST "https://<project-ref>.supabase.co/functions/v1/sync-games" -H "x-cron-secret: <your CRON_SECRET>"
   ```
   Each run is logged in the `sync_runs` table.
7. **Auth → URL Configuration** (for phase 2 onwards): set Site URL to `http://localhost:5173` and
   add redirect URLs `http://localhost:5173/auth/callback` and `hypeline://auth/callback`.

## Development

```bash
npm test
```

```bash
npm run typecheck
```

## Web app and macOS app

These are documented as each phase lands: phase 2 adds the web app, phase 6 adds the Tauri `.app`/`.dmg` build and
code-signing notes.
