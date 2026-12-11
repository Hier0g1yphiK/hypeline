/**
 * IGDB game JSON → a `games` table row (plus a score breakdown for reports).
 *
 * Choosing the release date: IGDB has one release_date per platform × region.
 * We use EU dates, fall back to worldwide, then to any region. From those we pick
 * the earliest upcoming one by END of period, so an exact "5 Mar 2027" wins over a
 * vague "2027" on another platform.
 */
import { comparePeriods, periodFrom, type Period } from '../dates.ts';
import { computeHypeScore, type DatePrecision, type ScoreBreakdown } from '../hype/score.ts';
import type { Lookups } from './lookups.ts';

/** Region preference, most preferred first. */
export const REGION_PREFERENCE = ['europe', 'worldwide'] as const;

export interface IgdbReleaseDate {
  date?: number; // unix seconds
  y?: number;
  m?: number;
  date_format?: number;
  release_region?: number;
  platform?: number;
}

export interface IgdbGame {
  id: number;
  name: string;
  slug: string;
  summary?: string;
  url?: string;
  updated_at?: number;
  first_release_date?: number;
  hypes?: number;
  game_type?: number;
  game_status?: number;
  cover?: { image_id?: string };
  genres?: number[];
  themes?: number[];
  platforms?: number[];
  videos?: { video_id?: string }[];
  involved_companies?: { company?: { name?: string }; developer?: boolean; publisher?: boolean }[];
  release_dates?: IgdbReleaseDate[];
}

export interface PlatformRelease {
  platform_id: number;
  release_date: string | null;
  date_precision: DatePrecision;
}

export interface GameRow {
  id: number;
  name: string;
  slug: string;
  summary: string | null;
  cover_image_id: string | null;
  genre_ids: number[];
  theme_ids: number[];
  platform_ids: number[];
  release_date: string | null;
  date_precision: DatePrecision;
  sort_date: string | null;
  platform_releases: PlatformRelease[];
  developer: string | null;
  publisher: string | null;
  video_ids: string[];
  game_type: string;
  game_status: string | null;
  hypes: number;
  follows: number;
  hype_score: number;
  igdb_url: string | null;
  igdb_updated_at: string | null;
}

export function precisionFromFormat(format: string | undefined): { precision: DatePrecision; quarter?: number } | null {
  if (!format) return null;
  // The live API names these "YYYYMMDD"/"YYYYMM"; the old enum docs used "YYYYMMMMDD"/"YYYYMMMM".
  if (format === 'YYYYMMDD' || format === 'YYYYMMMMDD') return { precision: 'day' };
  if (format === 'YYYYMM' || format === 'YYYYMMMM') return { precision: 'month' };
  if (format === 'YYYY') return { precision: 'year' };
  if (format === 'TBD') return { precision: 'tba' };
  const q = /^YYYYQ([1-4])$/.exec(format);
  if (q) return { precision: 'quarter', quarter: Number(q[1]) };
  return null;
}

export function releaseDateToPeriod(rd: IgdbReleaseDate, lookups: Pick<Lookups, 'dateFormats'>): Period {
  const fmt = precisionFromFormat(rd.date_format !== undefined ? lookups.dateFormats.get(rd.date_format) : undefined);
  // Without a known format, assume a full date if we have a timestamp.
  const precision: DatePrecision = fmt?.precision ?? (rd.date ? 'day' : 'tba');
  const ts = rd.date ? new Date(rd.date * 1000) : null;
  return periodFrom(precision, {
    y: rd.y ?? ts?.getUTCFullYear(),
    m: rd.m ?? (ts ? ts.getUTCMonth() + 1 : undefined),
    d: ts?.getUTCDate(),
    quarter: fmt?.quarter,
  });
}

/** Pick the release to show: preferred region, earliest upcoming by end of period. */
export function chooseRelease(
  dates: IgdbReleaseDate[],
  lookups: Pick<Lookups, 'dateFormats' | 'regions'>,
  today: string,
): Period {
  const tba: Period = { precision: 'tba', releaseDate: null, sortDate: null };
  if (dates.length === 0) return tba;

  const regionOf = (rd: IgdbReleaseDate) =>
    rd.release_region !== undefined ? lookups.regions.get(rd.release_region) : undefined;

  const all = dates.map((rd) => ({ rd, p: releaseDateToPeriod(rd, lookups) }));
  const upcomingDated = (xs: typeof all) =>
    xs.filter(({ p }) => p.sortDate !== null && p.sortDate >= today).map(({ p }) => p).sort(comparePeriods);

  // 1. An upcoming dated release, region by preference, then any region.
  //    (An EU early-access date from 2023 must not hide a 2027 full release elsewhere.)
  for (const region of REGION_PREFERENCE) {
    const hit = upcomingDated(all.filter(({ rd }) => regionOf(rd) === region))[0];
    if (hit) return hit;
  }
  const anyUpcoming = upcomingDated(all)[0];
  if (anyUpcoming) return anyUpcoming;

  // 2. Only undated entries left → TBA.
  if (all.some(({ p }) => p.sortDate === null)) return tba;

  // 3. Everything is in the past: return the latest, and the caller treats the game as released.
  return all.map(({ p }) => p).sort(comparePeriods).at(-1) ?? tba;
}

function platformReleases(game: IgdbGame, lookups: Pick<Lookups, 'dateFormats' | 'regions'>, today: string): PlatformRelease[] {
  const byPlatform = new Map<number, IgdbReleaseDate[]>();
  for (const rd of game.release_dates ?? []) {
    if (rd.platform === undefined) continue;
    byPlatform.set(rd.platform, [...(byPlatform.get(rd.platform) ?? []), rd]);
  }
  return [...byPlatform].map(([platform_id, rds]) => {
    const p = chooseRelease(rds, lookups, today);
    return { platform_id, release_date: p.releaseDate, date_precision: p.precision };
  });
}

export function normalizeGame(
  game: IgdbGame,
  ctx: { lookups: Lookups; follows: number; today: string },
): { row: GameRow; breakdown: ScoreBreakdown; platformSlugs: string[] } {
  const { lookups, follows, today } = ctx;
  const companies = game.involved_companies ?? [];
  const names = (pred: (c: (typeof companies)[number]) => boolean | undefined) =>
    [...new Set(companies.filter(pred).map((c) => c.company?.name).filter((n): n is string => !!n))];
  const developers = names((c) => c.developer);
  const publishers = names((c) => c.publisher);

  const platformIds = game.platforms ?? [];
  const platformSlugs = platformIds.map((id) => lookups.platforms.get(id)?.slug).filter((s): s is string => !!s);
  const videoIds = (game.videos ?? []).map((v) => v.video_id).filter((v): v is string => !!v);
  const hypes = game.hypes ?? 0;

  const breakdown = computeHypeScore({
    hypes,
    follows,
    platformSlugs,
    genreSlugs: (game.genres ?? []).map((id) => lookups.genres.get(id)?.slug).filter((s): s is string => !!s),
    // All publishers joined, so a co-publishing major counts.
    publisher: publishers.join(', ') || null,
    videoCount: videoIds.length,
  });

  const release = chooseRelease(game.release_dates ?? [], lookups, today);

  return {
    breakdown,
    platformSlugs,
    row: {
      id: game.id,
      name: game.name,
      slug: game.slug,
      summary: game.summary ?? null,
      cover_image_id: game.cover?.image_id ?? null,
      genre_ids: game.genres ?? [],
      theme_ids: game.themes ?? [],
      platform_ids: platformIds,
      release_date: release.releaseDate,
      date_precision: release.precision,
      sort_date: release.sortDate,
      platform_releases: platformReleases(game, lookups, today),
      developer: developers.slice(0, 2).join(', ') || null,
      publisher: publishers.slice(0, 2).join(', ') || null,
      video_ids: videoIds,
      game_type: (game.game_type !== undefined && lookups.gameTypes.get(game.game_type)) || 'unknown',
      game_status: (game.game_status !== undefined && lookups.gameStatuses.get(game.game_status)) || null,
      hypes,
      follows,
      hype_score: breakdown.score,
      igdb_url: game.url ?? null,
      igdb_updated_at: game.updated_at ? new Date(game.updated_at * 1000).toISOString() : null,
    },
  };
}
