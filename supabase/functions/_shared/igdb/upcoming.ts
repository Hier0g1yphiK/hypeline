/**
 * Fetch + normalise + filter upcoming games. Shared by the `sync-games` Edge Function
 * (which then writes to Postgres) and `scripts/preview-filter.ts` (which prints a report).
 *
 * IGDB requests per run: ~8 lookups + ⌈window games / 500⌉ + ⌈TBA games / 500⌉
 * + ⌈candidates / 500⌉ PopScore. Usually 15–25 requests, about 6 s at 3.5 req/s.
 */
import { EXCLUDED_GAME_TYPES, EXCLUDED_THEME_SLUGS } from '../hype/config.ts';
import { shouldStore, type ScoreBreakdown } from '../hype/score.ts';
import type { IgdbClient } from './client.ts';
import { loadLookups, type Lookups } from './lookups.ts';
import { normalizeGame, type GameRow, type IgdbGame } from './normalize.ts';

/** How far ahead to sync. */
export const WINDOW_MONTHS = 18;
/**
 * Pre-filter applied at IGDB to skip the long tail cheaply. Kept well below anything
 * that could reach a tier: ln(1+3) ≈ 1.4 → 14 points from hypes.
 */
export const PREFILTER_MIN_HYPES = 3;
/** TBA games need real momentum; also drops abandoned entries not touched in this long. */
export const TBA_MIN_HYPES = 10;
export const TBA_MAX_STALENESS_MONTHS = 24;

const GAME_FIELDS = [
  'name', 'slug', 'summary', 'url', 'updated_at', 'first_release_date', 'hypes', 'game_type', 'game_status',
  'cover.image_id', 'genres', 'themes', 'platforms', 'videos.video_id',
  'involved_companies.company.name', 'involved_companies.developer', 'involved_companies.publisher',
  'release_dates.date', 'release_dates.y', 'release_dates.m', 'release_dates.date_format',
  'release_dates.release_region', 'release_dates.platform',
].join(',');

export interface ScoredGame {
  row: GameRow;
  breakdown: ScoreBreakdown;
  platformSlugs: string[];
  stored: boolean;
}

export interface UpcomingResult {
  lookups: Lookups;
  today: string;
  windowEnd: string;
  /** Every candidate fetched, with stored=true for the ones that pass shouldStore. */
  games: ScoredGame[];
  followsSource: 'popscore_want_to_play' | 'none';
  igdbRequests: number;
}

const unix = (d: Date) => Math.floor(d.getTime() / 1000);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function addMonths(d: Date, months: number) {
  const r = new Date(d);
  r.setUTCMonth(r.getUTCMonth() + months);
  return r;
}

/**
 * PopScore values are normalised shares of all IGDB activity (Fable ≈ 0.00068), not counts.
 * We store them as parts-per-million integers (Fable ≈ 676), which lands them on a scale
 * similar to `hypes` so the same ln(1 + n) treatment works.
 */
export const POPSCORE_PPM = 1_000_000;

async function fetchWantToPlay(igdb: IgdbClient, typeId: number, ids: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const rows = await igdb.query<{ game_id: number; value: number }>(
      'popularity_primitives',
      `fields game_id, value; where popularity_type = ${typeId} & game_id = (${chunk.join(',')}); limit 500;`,
    );
    for (const r of rows) out.set(r.game_id, Math.round(r.value * POPSCORE_PPM));
  }
  return out;
}

export async function fetchUpcoming(igdb: IgdbClient, now = new Date()): Promise<UpcomingResult> {
  const lookups = await loadLookups(igdb);
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const windowEnd = addMonths(startOfToday, WINDOW_MONTHS);
  const today = isoDay(startOfToday);

  const allowedTypeIds = [...lookups.gameTypes].filter(([, key]) => !EXCLUDED_GAME_TYPES.has(key)).map(([id]) => id);
  if (allowedTypeIds.length === 0) throw new Error('No IGDB game_types resolved; check the game_types lookup');
  const typeFilter = `game_type = (${allowedTypeIds.join(',')})`;

  // 1. Dated games in the window. first_release_date is the earliest date across all
  //    platforms/regions, so already-released games (incl. new-platform ports) drop out here.
  const dated = await igdb.queryAll<IgdbGame>(
    'games',
    `fields ${GAME_FIELDS};
     where first_release_date >= ${unix(startOfToday)} & first_release_date < ${unix(windowEnd)}
       & ${typeFilter} & hypes >= ${PREFILTER_MIN_HYPES};
     sort id asc;`,
  );

  // 2. Undated (TBA) games with real momentum that were touched recently.
  const tba = await igdb.queryAll<IgdbGame>(
    'games',
    `fields ${GAME_FIELDS};
     where first_release_date = null & ${typeFilter} & hypes >= ${TBA_MIN_HYPES}
       & updated_at >= ${unix(addMonths(startOfToday, -TBA_MAX_STALENESS_MONTHS))};
     sort id asc;`,
  );

  const candidates = [...new Map([...dated, ...tba].map((g) => [g.id, g])).values()];

  // 3. "Want to Play" counts, which stand in for the deprecated games.follows.
  const follows = lookups.wantToPlayTypeId !== null
    ? await fetchWantToPlay(igdb, lookups.wantToPlayTypeId, candidates.map((g) => g.id))
    : new Map<number, number>();

  const games = candidates.flatMap((g) => {
    const n = normalizeGame(g, { lookups, follows: follows.get(g.id) ?? 0, today });
    // Every known release is already in the past (e.g. early access with no 1.0 date): not upcoming.
    if (n.row.sort_date !== null && n.row.sort_date < today) return [];
    if (n.row.theme_ids.some((id) => EXCLUDED_THEME_SLUGS.has(lookups.themes.get(id)?.slug ?? ''))) return [];
    const stored = shouldStore({
      hypeScore: n.row.hype_score,
      gameType: n.row.game_type,
      gameStatus: n.row.game_status,
      datePrecision: n.row.date_precision,
    });
    return [{ ...n, stored }];
  });

  return {
    lookups,
    today,
    windowEnd: isoDay(windowEnd),
    games,
    followsSource: lookups.wantToPlayTypeId !== null ? 'popscore_want_to_play' : 'none',
    igdbRequests: igdb.requestCount,
  };
}
