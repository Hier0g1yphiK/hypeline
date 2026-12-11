/**
 * ics-feed: a subscribable iCalendar feed of a user's tracked games.
 *
 *   GET /functions/v1/ics-feed?token=<profiles.ics_token>
 *
 * Calendar apps can't send a Supabase session, so the unguessable per-user token in
 * the URL is the credential (gateway JWT verification is off for this function, see
 * supabase/config.jsonc). Users can rotate it in Settings, which kills old URLs.
 * The service-role client is used only to resolve the token and read that one user's
 * tracked games; nothing else is exposed.
 *
 * Exact-day releases only (see _shared/ics.ts).
 *
 * Optional secret APP_URL (e.g. https://hypeline.example.com): event links go to the
 * app's game page instead of IGDB.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildIcs, type IcsGame } from '../_shared/ics.ts';
import { platformLabels } from '../_shared/platforms.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return text('method not allowed', 405);

  const token = new URL(req.url).searchParams.get('token') ?? '';
  // Same response for malformed and unknown tokens: don't reveal which tokens exist.
  if (!UUID.test(token)) return text('not found', 404);

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });

  const { data: profile, error: pErr } = await db.from('profiles').select('id').eq('ics_token', token).maybeSingle();
  if (pErr) return text('error', 500);
  if (!profile) return text('not found', 404);

  const { data: tracked, error: tErr } = await db.from('tracked_games').select('game_id').eq('user_id', profile.id);
  if (tErr) return text('error', 500);
  const ids = (tracked ?? []).map((t) => t.game_id as number);

  let games: IcsGame[] = [];
  if (ids.length > 0) {
    const [{ data: rows, error: gErr }, { data: platforms, error: plErr }] = await Promise.all([
      db
        .from('games')
        .select('id,name,summary,release_date,date_precision,platform_ids,developer,publisher,igdb_url')
        .in('id', ids)
        .eq('date_precision', 'day'),
      db.from('platforms').select('id,name,slug'),
    ]);
    if (gErr || plErr) return text('error', 500);
    const slugById = new Map((platforms ?? []).map((p) => [p.id as number, p.slug as string]));
    const nameBySlug = new Map((platforms ?? []).map((p) => [p.slug as string, p.name as string]));
    games = (rows ?? []).map((g) => ({
      ...g,
      platforms: platformLabels(
        (g.platform_ids as number[]).map((id) => slugById.get(id)).filter((s): s is string => !!s),
        nameBySlug,
      ),
    }));
  }

  const appUrl = env('APP_URL').replace(/\/$/, '');
  const body = buildIcs(games, {
    name: 'Hypeline: tracked releases',
    gameUrl: appUrl ? (id) => `${appUrl}/game/${id}` : undefined,
  });

  return new Response(req.method === 'HEAD' ? null : body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="hypeline.ics"',
      'Cache-Control': 'private, max-age=900',
    },
  });
});
