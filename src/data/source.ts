/**
 * Where the app's data comes from.
 *
 * - SupabaseSource (normal): reads the synced catalogue and the signed-in user's rows.
 * - DemoSource (VITE_SUPABASE_URL unset, or VITE_DEMO=1): reads public/demo-data.json
 *   (from `npm run export:demo`) and keeps the profile in localStorage. Lets the UI
 *   run before a Supabase project exists. Never used in a configured build.
 */
import type { Catalogue, DateChange, Game, OverrideAction, Overrides, Profile, ProfilePatch, SentNotification, Tracked } from './types.ts';

export interface DataSource {
  readonly kind: 'supabase' | 'demo';
  getCatalogue(): Promise<Catalogue>;
  /** In-window games (the timeline's universe). */
  getGames(): Promise<Game[]>;
  /** Specific games, including ones no longer in the window (e.g. released tracked games). */
  getGamesByIds(ids: number[]): Promise<Game[]>;
  getProfile(userId: string): Promise<Profile>;
  updateProfile(userId: string, patch: ProfilePatch): Promise<Profile>;
  getOverrides(userId: string): Promise<Overrides>;
  setOverride(userId: string, gameId: number, action: OverrideAction | null): Promise<void>;
  getTracked(userId: string): Promise<Tracked>;
  setTracked(userId: string, gameId: number, tracked: boolean): Promise<void>;
  /** Release date changes for these games detected since `sinceIso`, newest first. */
  getDateChanges(gameIds: number[], sinceIso: string): Promise<DateChange[]>;
  /** Store this device's push subscription (and the user's time zone, for 09:00 reminders). */
  savePushSubscription(userId: string, sub: { endpoint: string; p256dh: string; auth: string }, timezone: string): Promise<void>;
  deletePushSubscription(endpoint: string): Promise<void>;
  /** Ask the server to push a sample notification to all of this user's devices. */
  sendTestPush(): Promise<{ devices: number; ok: number }>;
  /** Reminders already sent (by web push or the Mac app) for releases on/after `sinceDate`. */
  getSentNotifications(userId: string, sinceDate: string): Promise<SentNotification[]>;
  recordNotifications(userId: string, rows: SentNotification[]): Promise<void>;
}

export const DEFAULT_PROFILE: Omit<Profile, 'id'> = {
  favorite_genre_ids: [],
  platform_ids: [],
  hype_tier: 'notable',
  notify_week_before: true,
  notify_day_of: true,
  onboarded_at: null,
  ics_token: null,
  timezone: 'UTC',
};
