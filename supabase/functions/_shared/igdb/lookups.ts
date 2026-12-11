/**
 * IGDB reference lookups, resolved BY NAME at sync time.
 *
 * IGDB replaced its fixed enums (category, status, region, …) with lookup endpoints
 * (game_types, game_statuses, release_date_regions, date_formats, popularity_types).
 * The docs don't list their ids, so we fetch them each sync and key them by a
 * normalised name ("Main Game" → "main_game"). The scoring config then uses stable
 * names, never magic numbers.
 */
import { MAJOR_PLATFORM_SLUGS } from '../hype/config.ts';
import type { IgdbClient } from './client.ts';

export const toKey = (s: string | null | undefined) =>
  (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export interface NamedRow {
  id: number;
  name: string;
  slug: string;
}

export interface Lookups {
  /** id → key, e.g. 0 → "main_game" */
  gameTypes: Map<number, string>;
  gameStatuses: Map<number, string>;
  /** id → raw format string, e.g. "YYYYMMMMDD", "YYYYQ3", "TBD" */
  dateFormats: Map<number, string>;
  /** id → key, e.g. "europe", "worldwide" */
  regions: Map<number, string>;
  /** popularity_type id for IGDB "Want to Play", or null if not found */
  wantToPlayTypeId: number | null;
  platforms: Map<number, NamedRow & { isMajor: boolean }>;
  genres: Map<number, NamedRow>;
  themes: Map<number, NamedRow>;
}

const byId = <T extends { id: number }, V>(rows: T[], f: (r: T) => V) => new Map(rows.map((r) => [r.id, f(r)]));

export async function loadLookups(igdb: IgdbClient): Promise<Lookups> {
  const [gameTypes, gameStatuses, dateFormats, regions, popTypes, platforms, genres, themes] = await Promise.all([
    igdb.queryAll<{ id: number; type: string }>('game_types', 'fields type; sort id asc;'),
    igdb.queryAll<{ id: number; status: string }>('game_statuses', 'fields status; sort id asc;'),
    igdb.queryAll<{ id: number; format: string }>('date_formats', 'fields format; sort id asc;'),
    igdb.queryAll<{ id: number; region: string }>('release_date_regions', 'fields region; sort id asc;'),
    igdb.queryAll<{ id: number; name: string; popularity_source?: number }>(
      'popularity_types', 'fields name, popularity_source; sort id asc;'),
    igdb.queryAll<NamedRow>('platforms', 'fields name, slug; sort id asc;'),
    igdb.queryAll<NamedRow>('genres', 'fields name, slug; sort id asc;'),
    igdb.queryAll<NamedRow>('themes', 'fields name, slug; sort id asc;'),
  ]);

  // Prefer IGDB's own "Want to Play" (lowest id) over any external-source type with the same name.
  const wtp = popTypes.filter((p) => toKey(p.name) === 'want_to_play').sort((a, b) => a.id - b.id)[0];

  return {
    gameTypes: byId(gameTypes, (r) => toKey(r.type)),
    gameStatuses: byId(gameStatuses, (r) => toKey(r.status)),
    dateFormats: byId(dateFormats, (r) => r.format.toUpperCase().trim()),
    regions: byId(regions, (r) => toKey(r.region)),
    wantToPlayTypeId: wtp?.id ?? null,
    platforms: byId(platforms, (r) => ({ ...r, isMajor: MAJOR_PLATFORM_SLUGS.has(r.slug) })),
    genres: byId(genres, (r) => r),
    themes: byId(themes, (r) => r),
  };
}
