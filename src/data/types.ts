import type { HypeTier } from '@shared/hype/config.ts';
import type { DatePrecision } from '@shared/hype/score.ts';

/** A row of `public.games`, as the frontend uses it. */
export interface Game {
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
  developer: string | null;
  publisher: string | null;
  video_ids: string[];
  game_type: string;
  game_status: string | null;
  hypes: number;
  follows: number;
  hype_score: number;
  igdb_url: string | null;
}

export interface NamedRef {
  id: number;
  name: string;
  slug: string;
}

export interface Platform extends NamedRef {
  is_major: boolean;
}

export interface Catalogue {
  genres: NamedRef[];
  themes: NamedRef[];
  platforms: Platform[];
}

export interface Profile {
  id: string;
  favorite_genre_ids: number[];
  platform_ids: number[];
  hype_tier: HypeTier;
  notify_week_before: boolean;
  notify_day_of: boolean;
  onboarded_at: string | null;
  /** Secret for the subscribable .ics feed URL (null in demo mode). */
  ics_token: string | null;
  /** IANA zone; reminders go out at 09:00 here. */
  timezone: string;
}

export type ProfilePatch = Partial<Omit<Profile, 'id'>>;

export type OverrideAction = 'pin' | 'hide';
export type Overrides = Map<number, OverrideAction>;

/** game_id → when it was starred (ISO). */
export type Tracked = Map<number, string>;

/** A row of `public.notifications_sent` (dedupes reminders across devices). */
export interface SentNotification {
  game_id: number;
  kind: 'week_before' | 'day_of';
  release_date: string;
}

/** A row of `public.release_date_changes`. */
export interface DateChange {
  id: number;
  game_id: number;
  old_date: string | null;
  old_precision: DatePrecision | null;
  new_date: string | null;
  new_precision: DatePrecision | null;
  detected_at: string;
}

/** Columns fetched for list views (leaves out nothing heavy; summary is short). */
export const GAME_COLUMNS =
  'id,name,slug,summary,cover_image_id,genre_ids,theme_ids,platform_ids,release_date,date_precision,sort_date,' +
  'developer,publisher,video_ids,game_type,game_status,hypes,follows,hype_score,igdb_url';
