/**
 * send-notifications: web push release reminders.
 *
 * Two ways in:
 *  - Hourly cron (pg_cron → invoke_edge_function, header `x-cron-secret`): finds every
 *    user with a push subscription who is due a reminder (see _shared/notify.ts) and sends it.
 *  - Test push (POST with the user's Supabase JWT in `Authorization` and body {"test": true}):
 *    sends a sample notification to that user's own devices only. Used by Settings.
 *
 * Gateway JWT verification is off (supabase/config.jsonc) so cron can call it; this code
 * checks the cron secret or validates the user's JWT itself.
 *
 * Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { localClock, planNotifications, sentKey, type NotifyGame } from '../_shared/notify.ts';
import { platformLabels } from '../_shared/platforms.ts';
import { sendPush, type PushPayload, type PushTarget, type VapidKeys } from '../_shared/webpush.ts';

const env = (k: string) => Deno.env.get(k) ?? '';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });

// Settings calls the test endpoint from the browser.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const vapid = (): VapidKeys | null => {
  const v = { publicKey: env('VAPID_PUBLIC_KEY'), privateKey: env('VAPID_PRIVATE_KEY'), subject: env('VAPID_SUBJECT') || 'mailto:hypeline@example.com' };
  return v.publicKey && v.privateKey ? v : null;
};

type Db = ReturnType<typeof createClient>;
interface SubRow extends PushTarget {
  id: number;
  user_id: string;
}

/** Send one payload to all of a user's devices; drop subscriptions the push service says are dead. */
async function deliver(db: Db, subs: SubRow[], payload: PushPayload, keys: VapidKeys) {
  let ok = 0;
  const gone: number[] = [];
  const errors: string[] = [];
  for (const s of subs) {
    try {
      const r = await sendPush(s, payload, keys);
      if (r.ok) ok++;
      else if (r.gone) gone.push(s.id);
      else errors.push(`${r.status} ${r.error ?? ''}`.trim());
    } catch (e) {
      errors.push(String(e));
    }
  }
  if (gone.length) await db.from('push_subscriptions').delete().in('id', gone);
  return { ok, gone: gone.length, errors };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const keys = vapid();
  if (!keys) return json({ error: 'VAPID keys not configured' }, 500);
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });

  const cronSecret = env('CRON_SECRET');
  const isCron = !!cronSecret && timingSafeEqual(req.headers.get('x-cron-secret') ?? '', cronSecret);

  // ── Test push for the signed-in user ──
  if (!isCron) {
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const body = await req.json().catch(() => ({}));
    if (!jwt || body?.test !== true) return json({ error: 'unauthorized' }, 401);
    const { data: user, error } = await db.auth.getUser(jwt);
    if (error || !user.user) return json({ error: 'unauthorized' }, 401);

    const { data: subs } = await db.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth').eq('user_id', user.user.id);
    if (!subs?.length) return json({ error: 'no push subscription for this account' }, 404);
    const result = await deliver(db, subs as SubRow[], {
      title: 'Hypeline notifications are on',
      body: "You'll hear a week before and on the day your tracked games come out.",
      url: '/tracked',
      tag: 'test',
    }, keys);
    return json({ devices: subs.length, ...result }, result.ok ? 200 : 502);
  }

  // ── Hourly reminders ──
  const startedAt = Date.now();
  const { data: subRows, error: sErr } = await db.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth');
  if (sErr) return json({ error: sErr.message }, 500);
  const subsByUser = new Map<string, SubRow[]>();
  for (const s of (subRows ?? []) as SubRow[]) subsByUser.set(s.user_id, [...(subsByUser.get(s.user_id) ?? []), s]);
  const userIds = [...subsByUser.keys()];
  if (!userIds.length) return json({ users: 0, notifications: 0 });

  // Release dates within reach of any time zone: yesterday … 8 days ahead (UTC).
  const utcToday = new Date().toISOString().slice(0, 10);
  const shift = (d: number) => new Date(Date.parse(utcToday) + d * 86_400_000).toISOString().slice(0, 10);
  const [lo, hi] = [shift(-1), shift(8)];

  const [profiles, tracked, sent, platforms] = await Promise.all([
    db.from('profiles').select('id,timezone,notify_week_before,notify_day_of').in('id', userIds),
    db
      .from('tracked_games')
      .select('user_id, games!inner(id,name,release_date,date_precision,platform_ids)')
      .in('user_id', userIds)
      .eq('games.date_precision', 'day')
      .gte('games.release_date', lo)
      .lte('games.release_date', hi),
    db.from('notifications_sent').select('user_id,game_id,kind,release_date').in('user_id', userIds).gte('release_date', lo),
    db.from('platforms').select('id,name,slug'),
  ]);
  for (const r of [profiles, tracked, sent, platforms]) if (r.error) return json({ error: r.error.message }, 500);

  const slugById = new Map((platforms.data ?? []).map((p) => [p.id as number, p.slug as string]));
  const nameBySlug = new Map((platforms.data ?? []).map((p) => [p.slug as string, p.name as string]));
  const gamesByUser = new Map<string, NotifyGame[]>();
  for (const row of (tracked.data ?? []) as unknown as { user_id: string; games: NotifyGame & { platform_ids: number[] } }[]) {
    const g = row.games;
    const labels = platformLabels(g.platform_ids.map((id) => slugById.get(id)).filter((s): s is string => !!s), nameBySlug);
    gamesByUser.set(row.user_id, [...(gamesByUser.get(row.user_id) ?? []), { ...g, platforms: labels }]);
  }
  const sentByUser = new Map<string, Set<string>>();
  for (const s of sent.data ?? []) {
    const set = sentByUser.get(s.user_id) ?? new Set<string>();
    set.add(sentKey(s.game_id, s.kind, s.release_date));
    sentByUser.set(s.user_id, set);
  }

  let notifications = 0, delivered = 0, removed = 0;
  const errors: string[] = [];
  for (const p of profiles.data ?? []) {
    const games = gamesByUser.get(p.id);
    if (!games?.length) continue;
    const clock = localClock(p.timezone);
    const plan = planNotifications({
      localDate: clock.date,
      localHour: clock.hour,
      weekBefore: p.notify_week_before,
      dayOf: p.notify_day_of,
      games,
      alreadySent: sentByUser.get(p.id) ?? new Set(),
    });
    for (const n of plan) {
      notifications++;
      const r = await deliver(db, subsByUser.get(p.id) ?? [], n.payload, keys);
      removed += r.gone;
      errors.push(...r.errors);
      if (r.ok > 0) {
        delivered++;
        // Record only once delivered somewhere, so a failed send is retried next hour.
        const { error } = await db.from('notifications_sent').upsert(
          n.records.map((x) => ({ user_id: p.id, game_id: x.gameId, kind: x.kind, release_date: x.releaseDate })),
          { ignoreDuplicates: true },
        );
        if (error) errors.push(error.message);
      }
    }
  }

  return json({ users: userIds.length, notifications, delivered, removedSubscriptions: removed, errors: errors.slice(0, 10), ms: Date.now() - startedAt });
});
