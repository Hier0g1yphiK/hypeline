/**
 * Glue between the React app and the macOS shell. Renders nothing; does nothing
 * outside Tauri. All native calls go through src/platform/tauri.ts.
 */
import { localClock, planNotifications, sentKey, type NotifyGame } from '@shared/notify.ts';
import { platformLabels } from '@shared/platforms.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, type NavigateFunction } from 'react-router';
import { source, useCatalogue, useGames, useGamesByIds, useProfile, useTracked } from '@/data/hooks.ts';
import type { Game } from '@/data/types.ts';
import { trayModel } from '@/features/tracked/tray.ts';
import { localToday } from '@/features/timeline/timeline.ts';
import { supabase } from '@/lib/supabase.ts';
import { isTauri, tauri } from '@/platform/index.ts';

const REMINDER_INTERVAL_MS = 15 * 60 * 1000;
const ASKED_KEY = 'hypeline.desktop.askedNotifications';

// ── Always mounted (also when signed out) ──────────────────────────────────

/** Menu/tray navigation, hypeline:// deep links (incl. sign-in), external links. */
export function TauriShell() {
  const navigate = useNavigate();
  const handled = useRef(new Set<string>());

  useEffect(() => {
    if (!isTauri()) return;
    document.documentElement.classList.add('tauri');
    const cleanups: (() => void)[] = [];
    let cancelled = false;

    void tauri().then(async (t) => {
      if (cancelled) return;
      cleanups.push(t.interceptExternalLinks());
      cleanups.push(await t.onNavigate((path) => navigate(path)));
      cleanups.push(
        await t.onDeepLink((url) => {
          if (handled.current.has(url)) return; // the launch URL can arrive twice
          handled.current.add(url);
          void handleDeepLink(url, navigate);
        }),
      );
    });
    return () => {
      cancelled = true;
      cleanups.forEach((c) => c());
    };
  }, [navigate]);

  return null;
}

/**
 * hypeline://auth/callback?code=… finishes the magic-link sign-in: the PKCE verifier
 * was stored in this app when the link was requested, so the code is exchanged here.
 * Any other hypeline://<path> routes inside the app (e.g. hypeline://game/123).
 */
export async function handleDeepLink(raw: string, navigate: NavigateFunction) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return;
  }
  if (url.protocol !== 'hypeline:') return;
  const route = `/${url.host}${url.pathname}`.replace(/\/+$/, '') || '/';

  if (route === '/auth/callback') {
    const params = new URLSearchParams(url.search + url.hash.replace(/^#/, '&'));
    const fail = (msg: string) => navigate(`/auth/callback?error_description=${encodeURIComponent(msg)}`, { replace: true });
    const code = params.get('code');
    if (params.get('error_description')) return fail(params.get('error_description')!);
    if (!code || !supabase) return fail('This sign-in link is missing its code. Request a new one.');
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail(error.message);
    navigate('/', { replace: true });
    return;
  }
  navigate(route + url.search);
}

// ── Mounted when signed in ─────────────────────────────────────────────────

/** Current local date, re-read every minute so the tray rolls over at midnight. */
function useToday() {
  const [today, setToday] = useState(localToday);
  useEffect(() => {
    const id = setInterval(() => setToday(localToday()), 60_000);
    return () => clearInterval(id);
  }, []);
  return today;
}

/** Keeps the menu bar item current and sends native reminders while the app runs. */
export function DesktopSync({ userId }: { userId: string }) {
  const tracked = useTracked(userId);
  const games = useGames();
  const catalogue = useCatalogue();
  const profile = useProfile(userId);
  const today = useToday();

  const ids = useMemo(() => [...(tracked.data?.keys() ?? [])], [tracked.data]);
  const inWindow = useMemo(() => new Map((games.data ?? []).map((g) => [g.id, g])), [games.data]);
  const missing = useMemo(() => (games.data ? ids.filter((id) => !inWindow.has(id)) : []), [ids, inWindow, games.data]);
  const extra = useGamesByIds(missing);
  const trackedGames = useMemo<Game[] | null>(() => {
    if (!tracked.data || !games.data) return null;
    return [...ids.map((id) => inWindow.get(id)).filter((g): g is Game => !!g), ...(extra.data ?? [])];
  }, [tracked.data, games.data, ids, inWindow, extra.data]);

  // Menu bar: on every tracking change, and when the day rolls over.
  useEffect(() => {
    if (!isTauri() || !trackedGames) return;
    void tauri().then((t) => t.updateTray(trayModel(trackedGames, today)).catch(() => {}));
  }, [trackedGames, today]);

  // Native reminders: same rules as web push (_shared/notify.ts), deduped through
  // notifications_sent so a device that got a web push doesn't get it twice.
  const running = useRef(false);
  const weekBefore = profile.data?.notify_week_before;
  const dayOf = profile.data?.notify_day_of;
  useEffect(() => {
    if (!isTauri() || !trackedGames || weekBefore === undefined || dayOf === undefined || !catalogue.data) return;
    const slugById = new Map(catalogue.data.platforms.map((p) => [p.id, p.slug]));
    const nameBySlug = new Map(catalogue.data.platforms.map((p) => [p.slug, p.name]));
    const notifyGames: NotifyGame[] = trackedGames.map((g) => ({
      ...g,
      platforms: platformLabels(g.platform_ids.map((id) => slugById.get(id)).filter((s): s is string => !!s), nameBySlug),
    }));

    const run = async () => {
      if (running.current || (!weekBefore && !dayOf)) return;
      running.current = true;
      try {
        const t = await tauri();
        // Ask once (macOS shows its own prompt); after that, respect the user's choice.
        const ask = !localStorage.getItem(ASKED_KEY);
        localStorage.setItem(ASKED_KEY, '1');
        if (!(await t.notificationsAllowed(ask))) return;

        const clock = localClock(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
        const since = new Date(Date.parse(clock.date) - 86_400_000).toISOString().slice(0, 10);
        const sent = await source.getSentNotifications(userId, since);
        const plan = planNotifications({
          localDate: clock.date,
          localHour: clock.hour,
          weekBefore,
          dayOf,
          games: notifyGames,
          alreadySent: new Set(sent.map((s) => sentKey(s.game_id, s.kind, s.release_date))),
        });
        for (const n of plan) {
          // Record first: if that fails we'd rather skip than notify twice.
          await source.recordNotifications(userId, n.records.map((r) => ({ game_id: r.gameId, kind: r.kind, release_date: r.releaseDate })));
          t.notify(n.payload.title, n.payload.body);
        }
      } catch (e) {
        console.warn('reminder check failed', e);
      } finally {
        running.current = false;
      }
    };

    void run();
    const id = setInterval(run, REMINDER_INTERVAL_MS);
    return () => clearInterval(id);
  }, [userId, trackedGames, weekBefore, dayOf, catalogue.data, today]);

  return null;
}

/** Invisible strip along the top of full-screen pages (sign-in, onboarding) so the window can be dragged. */
export function DragStrip() {
  if (!isTauri()) return null;
  return <div data-tauri-drag-region className="fixed inset-x-0 top-0 z-50 h-8" />;
}
