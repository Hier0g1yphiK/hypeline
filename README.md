# Hypeline

Tracks the year's big, anticipated video game releases, filtered to your genres. It runs as
an installable web app (PWA) and as a native macOS app (Tauri v2) from one React codebase.

Live at <https://hypeline.hiero-apps.workers.dev>. The macOS app is built locally (see
[macOS app](#macos-app)).

## How it works

```
IGDB ──(Twitch app token, server-side only)──▶ sync-games Edge Function (daily pg_cron)
                                                     │  normalise · score · filter
                                                     ▼
                                       Supabase Postgres (games, …)
                                                     ▲
                         React app (web PWA + Tauri) reads Supabase only

Calendar apps ──webcal://…/ics-feed?token=<private>──▶ ics-feed Edge Function ──▶ tracked games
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
    _shared/                   pure TS shared by Edge Functions, scripts and the frontend
      hype/config.ts           ← tuning knobs: weights, boosts, tier thresholds, publishers
      hype/score.ts            scoring + visibility rules
      dates.ts                 date precision (day / month / quarter / year / TBA)
      ics.ts                   iCalendar export (exact dates only), used by download + feed
      notify.ts                who gets which reminder, when (+ tests)
      webpush.ts               VAPID + RFC 8291 encryption on WebCrypto (+ RFC test vector)
      platforms.ts             short platform labels
      igdb/                    client (rate-limited), lookups, normalise, fetchUpcoming
    sync-games/                daily sync Edge Function
    ics-feed/                  subscribable calendar of a user's tracked games
    send-notifications/        hourly push reminders + test push
scripts/preview-filter.ts      tuning report straight from IGDB (no DB needed)
src-tauri/                     macOS app shell (Tauri v2): tray, menus, deep links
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
4. Deploy the functions (bundled server-side, no Docker). Both skip gateway JWT checks on
   purpose: cron and calendar apps can't send a Supabase session. `sync-games` checks
   `x-cron-secret`, and `ics-feed` checks the per-user token in its URL.
   ```bash
   npx supabase functions deploy sync-games --use-api --no-verify-jwt
   ```
   ```bash
   npx supabase functions deploy ics-feed --use-api --no-verify-jwt
   ```
   Optional: `npx supabase secrets set APP_URL=https://hypeline.hiero-apps.workers.dev`
   so calendar events link to the app's game page instead of IGDB.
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

## Web app

```bash
npm run dev
```

Opens on <http://localhost:5173>.

- **With Supabase:** put `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`
  (Dashboard → Project Settings → API keys). Sign in with an emailed magic link, then
  onboarding (genres, optional platforms) saves to your profile.
  Open the link in the **same browser** you requested it from: sign-in uses PKCE, and the
  verifier is stored in that browser. The hosted email sender is rate-limited (a few per
  hour); add custom SMTP under Auth settings if you hit it.
- **Demo mode (no Supabase yet):** leave those two empty. The app then reads
  `public/demo-data.json` and keeps settings in the browser. Generate the file from live
  IGDB with:
  ```bash
  npm run export:demo
  ```
  To use demo data even with Supabase configured, run it on its own port (5174), alongside
  the normal dev server:
  ```bash
  npm run dev:demo
  ```
  Demo mode has no sync, so the "Recently delayed / changed" feed stays empty unless you
  seed `hypeline.demo.dateChanges` in localStorage.

Production build:

```bash
npm run build
```

Serve the build on port 5173 (stop `npm run dev` first). The same origin keeps your existing
sign-in, and magic links already redirect there:

```bash
npm run preview
```

## PWA, offline and push notifications

**Install:** the production build is an installable PWA: Chrome/Edge "Install app",
Android "Add to Home Screen", and on iOS Safari Share → Add to Home Screen. Icons are
generated from one design by `npm run icons` (also writes `assets/icon-1024.png` for the
Mac app).

**Offline:** the service worker (`src/sw/sw.ts`) precaches the app shell and every page's
code, and keeps IGDB covers and YouTube thumbnails (cache-first, size-capped). Your data
(timeline, tracked games, settings) comes from the React Query cache saved in
localStorage, so the app opens with your last-synced data and no network. The cache is
cleared on sign-out. The service worker only runs in production builds, not `npm run dev`.
To try it on demo data, run the line below, open it once, then stop the server and reload:

```bash
npm run preview:demo
```

**Notifications:** tracked games with an exact date trigger a reminder 1–7 days before
and on release day, around 09:00 in each user's time zone. They're sent by the
`send-notifications` Edge Function, run hourly by pg_cron, and encrypted end to end with
Web Push (VAPID + aes128gcm, implemented on WebCrypto in
`supabase/functions/_shared/webpush.ts`). One-time setup:

1. Generate keys. The subject is the contact address push services can use about abuse:
   ```bash
   npm run vapid -- --subject mailto:you@example.com
   ```
   This writes `VAPID_*` to `supabase/functions/.env` and the public key to `.env` as
   `VITE_VAPID_PUBLIC_KEY`. Re-running needs `--force`, and new keys cut off every
   existing subscription.
2. Push the secrets, apply the migration (adds `profiles.timezone` and the hourly job),
   deploy the function, then rebuild the web app so it picks up the public key:
   ```bash
   npx supabase secrets set --env-file supabase/functions/.env
   ```
   ```bash
   npx supabase db push --remote
   ```
   ```bash
   npx supabase functions deploy send-notifications --use-api --no-verify-jwt
   ```
3. In the app: Settings → Notifications → **Turn on notifications**, then **Send a test**.

iOS only delivers web push to Home Screen apps (iOS 16.4+), and the Settings screen says
so when needed. Signing out unsubscribes the device.

### Frontend layout

```
src/
  app/            routes, auth/onboarding gate, app shell (header + mobile tab bar)
  data/           DataSource interface, Supabase + demo implementations, React Query hooks
  features/       auth, onboarding, timeline (grouping logic + tests), calendar (month grid +
                  tests), game (detail page, trailer), tracked (list, countdowns, date-change
                  feed + tests), settings
  components/     Cover, Chip, GameRow, pickers, track buttons, icons
  lib/            env, supabase client, IGDB image URLs, date formatting, .ics helpers
  platform/       web vs. Tauri differences (files, links, service worker, push, tray)
  sw/             service worker: precache, image caching, push display
```

The scoring and date code in `supabase/functions/_shared/` is imported as `@shared/…`,
so the slider uses exactly the same rules as the sync.

### Calendar export

Settings → Calendar gives each user a private feed URL (`webcal://…/ics-feed?token=…`) for
Apple Calendar, Google Calendar or Outlook. The feed holds tracked games with an **exact**
release day, as all-day events. Each event's UID is stable per game, so a delay moves the
existing event when the calendar app next refreshes. "Reset link" rotates the token and kills
the old URL. A one-off `.ics` download is on the Calendar page and in Settings.

## Deploying the web app

The production site is an assets-only Cloudflare Worker serving `dist/`
(`cloudflare.config.ts`). There's no server code: the browser talks to Supabase directly.

```bash
npx cf auth login     # once; cf keeps its own credentials
npm run deploy        # typecheck + build, then cf deploy ./dist
```

- **URL:** <https://hypeline.hiero-apps.workers.dev>. `cf deploy` prints the version ID;
  roll back from the dashboard (Workers & Pages → hypeline → Deployments).
- **Env:** the `VITE_*` values in `.env` are baked in at build time, so deploy from a
  checkout that has them. They're all public: the publishable key is protected by RLS.
- **Routing:** `notFoundHandling: "single-page-application"` serves `index.html` for client
  routes like `/calendar` and `/auth/callback`.
- **Headers:** `public/_headers` sets the CSP (kept in step with the Mac app's in
  `src-tauri/tauri.conf.json`), `no-cache` on `sw.js` and the manifest so updates aren't
  stuck, and long-lived caching for hashed `/assets/*`.
- **Auth:** the live URL is the Supabase `site_url`, and its `/auth/callback` is in
  `additional_redirect_urls` (`supabase/config.jsonc`, applied with
  `npx supabase config push`). A new domain needs adding there too.
- **Custom domain:** add `domains` to the Worker in `cloudflare.config.ts` for a zone on
  your account, then add the new URL to the Supabase auth URLs and `APP_URL`.

## macOS app

A Tauri v2 shell around the same frontend. Native code is in `src-tauri/src/lib.rs`, and
the frontend's native calls all go through `src/platform/` (`tauri.ts` is only loaded
inside the app). Features:

- **Menu bar countdown**: e.g. `Fable · 12d`, with a dropdown of your next 5 tracked
  releases plus "Open Hypeline" and "Quit". It updates when tracking changes and at
  midnight.
- **Close to menu bar**: the red button and ⌘W hide the window; ⌘Q quits; clicking the
  Dock icon brings it back. Size and position are remembered.
- **Native reminders**: the same rules as web push (`_shared/notify.ts`), sent by the
  app while it runs. They're recorded in `notifications_sent`, so you never get both a
  web push and a Mac notification for the same release.
- **Open at login** (Settings → Mac app): starts hidden in the menu bar.
- **Overlay title bar**, an Edit menu (so copy/paste work), and ⌘1/⌘2/⌘3 for Timeline,
  Calendar, Tracked. ⌘, opens Settings.
- **Sign-in by deep link**: in the app, the magic link points at
  `hypeline://auth/callback` (already in the Supabase redirect allow-list). Opening the
  email on the same Mac hands the code back to the app, which finishes sign-in.
- **.ics export** uses a native save panel; external links open in your browser.

### Prerequisites

- Xcode Command Line Tools (`xcode-select --install`)
- Rust via [rustup](https://rustup.rs), plus both Mac targets for universal builds:
  ```bash
  rustup target add aarch64-apple-darwin x86_64-apple-darwin
  ```

### Develop

```bash
npm run tauri:dev
```

This starts Vite on 5173 and opens the app against it, with hot reload. Deep links don't
work in dev, because macOS only routes `hypeline://` to an installed app bundle. To sign
in during development, build once and install that copy (below), or sign in on the web.

### Build

```bash
npm run tauri:build
```

This makes a universal (Apple Silicon + Intel) build:

- `src-tauri/target/universal-apple-darwin/release/bundle/macos/Hypeline.app`
- `src-tauri/target/universal-apple-darwin/release/bundle/dmg/Hypeline_<version>_universal.dmg`

If the DMG step fails with `Finder got an error: AppleEvent timed out`, macOS blocked the
script that arranges the DMG window. Allow your terminal under System Settings → Privacy &
Security → Automation → Finder and build again. Or build the DMG without the layout step
(the `.app` is already built):

```bash
cd src-tauri/target/universal-apple-darwin/release/bundle/dmg
STAGE=$(mktemp -d) && cp -R ../macos/Hypeline.app "$STAGE/"
./bundle_dmg.sh --volname Hypeline --app-drop-link 430 190 --skip-jenkins Hypeline_0.1.0_universal.dmg "$STAGE"
```

App icons come from `assets/icon-1024.png`. After changing the design, run
`npm run icons` then `npm run tauri:icons`.

### Running it unsigned

The build isn't signed or notarised, so Gatekeeper blocks the first launch. Either
right-click **Hypeline.app → Open → Open** once, or clear the quarantine flag after
copying it to Applications:

```bash
xattr -dr com.apple.quarantine /Applications/Hypeline.app
```

### Signing and notarisation (for sharing builds)

Needs a paid Apple Developer account.

1. In Xcode → Settings → Accounts, create a **Developer ID Application** certificate. Find
   its name:
   ```bash
   security find-identity -v -p codesigning
   ```
2. Create an app-specific password at <https://account.apple.com> (Sign-In and Security →
   App-Specific Passwords).
3. Build with these set in your shell (never commit them). Tauri signs the app with the
   hardened runtime, submits it to Apple's notary service, and staples the ticket:
   ```bash
   export APPLE_SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
   export APPLE_ID="you@example.com"
   export APPLE_PASSWORD="<app-specific password>"
   export APPLE_TEAM_ID="TEAMID"
   npm run tauri:build
   ```
4. Check the result:
   ```bash
   spctl -a -vvv -t install src-tauri/target/universal-apple-darwin/release/bundle/macos/Hypeline.app
   ```
   It should report `source=Notarized Developer ID`.

The bundle identifier is `app.hypeline.mac` (`src-tauri/tauri.conf.json`). Change it
before your first signed release if you own a domain: notarisation and the login item
are tied to it.
