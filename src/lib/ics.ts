import { buildIcs, isExportable, type IcsGame } from '@shared/ics.ts';
import { platformLabels } from '@shared/platforms.ts';
import type { Catalogue, Game } from '@/data/types.ts';
import { saveFile } from '@/platform/index.ts';
import { IS_DEMO, SUPABASE_URL } from './env.ts';

export { isExportable };

function toIcsGames(games: Game[], catalogue: Catalogue): IcsGame[] {
  const slugById = new Map(catalogue.platforms.map((p) => [p.id, p.slug]));
  const nameBySlug = new Map(catalogue.platforms.map((p) => [p.slug, p.name]));
  return games.map((g) => ({
    ...g,
    platforms: platformLabels(g.platform_ids.map((id) => slugById.get(id)).filter((s): s is string => !!s), nameBySlug),
  }));
}

/** Save a one-off .ics of these games (exact dates only). Returns how many events it held, or null if cancelled. */
export async function downloadIcs(games: Game[], catalogue: Catalogue, name = 'Hypeline'): Promise<number | null> {
  const events = toIcsGames(games.filter(isExportable), catalogue);
  const body = buildIcs(events, { name, gameUrl: (id) => `${location.origin}/game/${id}` });
  const saved = await saveFile('hypeline.ics', body, 'text/calendar;charset=utf-8');
  return saved ? events.length : null;
}

/** Subscription URLs for the ics-feed function. Null in demo mode (no backend). */
export function feedUrls(token: string | null | undefined) {
  if (IS_DEMO || !token) return null;
  const https = `${SUPABASE_URL}/functions/v1/ics-feed?token=${token}`;
  const webcal = https.replace(/^https?:/, 'webcal:');
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`,
  };
}
