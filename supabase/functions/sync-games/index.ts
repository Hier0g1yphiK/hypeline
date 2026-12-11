/**
 * sync-games: daily IGDB → Postgres sync (scheduled by pg_cron, see migrations/*_cron.sql).
 *
 * Auth: requires header `x-cron-secret: $CRON_SECRET`. Gateway JWT verification is
 * off for this function (supabase/config.jsonc), so this check is the only gate.
 *
 * Secrets (supabase secrets set …): IGDB_CLIENT_ID, IGDB_CLIENT_SECRET, CRON_SECRET.
 * SUPABASE_URL and the service-role key are injected by the platform.
 *
 * Manual run:
 *   curl -X POST "$SUPABASE_URL/functions/v1/sync-games" -H "x-cron-secret: $CRON_SECRET"
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createIgdbClient } from '../_shared/igdb/client.ts';
import { fetchUpcoming } from '../_shared/igdb/upcoming.ts';

const env = (k: string) => Deno.env.get(k) ?? '';

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { 'Content-Type': 'application/json' } });

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

Deno.serve(async (req) => {
  const cronSecret = env('CRON_SECRET');
  if (!cronSecret || !timingSafeEqual(req.headers.get('x-cron-secret') ?? '', cronSecret)) {
    return json({ error: 'unauthorized' }, 401);
  }

  const serviceKey = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY');
  const db = createClient(env('SUPABASE_URL'), serviceKey, { auth: { persistSession: false } });

  const runStartedAt = new Date().toISOString();
  const { data: run, error: runErr } = await db.from('sync_runs').insert({ started_at: runStartedAt }).select('id').single();
  if (runErr) return json({ error: runErr.message }, 500);

  try {
    const igdb = createIgdbClient({ clientId: env('IGDB_CLIENT_ID'), clientSecret: env('IGDB_CLIENT_SECRET') });
    const result = await fetchUpcoming(igdb);
    const { lookups } = result;

    // Reference data
    const must = (e: { message: string } | null) => { if (e) throw new Error(e.message); };
    must((await db.from('genres').upsert([...lookups.genres.values()].map(({ id, name, slug }) => ({ id, name, slug })))).error);
    must((await db.from('themes').upsert([...lookups.themes.values()].map(({ id, name, slug }) => ({ id, name, slug })))).error);
    must((await db.from('platforms').upsert(
      [...lookups.platforms.values()].map(({ id, name, slug, isMajor }) => ({ id, name, slug, is_major: isMajor })),
    )).error);

    // Games. first_seen_at is left out of the payload so upserts keep the original value.
    const syncedAt = new Date().toISOString();
    const rows = result.games.filter((g) => g.stored).map((g) => ({ ...g.row, synced_at: syncedAt, in_window: true }));
    for (const part of chunk(rows, 500)) {
      must((await db.from('games').upsert(part, { onConflict: 'id' })).error);
    }

    // Anything not refreshed this run has been released or fell out of scope.
    const { count: retired, error: retireErr } = await db
      .from('games')
      .update({ in_window: false }, { count: 'exact' })
      .eq('in_window', true)
      .lt('synced_at', syncedAt);
    must(retireErr);

    const { count: dateChanges, error: changeErr } = await db
      .from('release_date_changes')
      .select('id', { count: 'exact', head: true })
      .gte('detected_at', runStartedAt);
    must(changeErr);

    const summary = {
      games_fetched: result.games.length,
      games_upserted: rows.length,
      games_retired: retired ?? 0,
      date_changes: dateChanges ?? 0,
    };
    await db.from('sync_runs').update({ ...summary, finished_at: new Date().toISOString() }).eq('id', run.id);
    return json({ ok: true, ...summary, follows_source: result.followsSource, igdb_requests: igdb.requestCount });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('sync-games failed:', message);
    await db.from('sync_runs').update({ error: message, finished_at: new Date().toISOString() }).eq('id', run.id);
    return json({ ok: false, error: message }, 500);
  }
});
