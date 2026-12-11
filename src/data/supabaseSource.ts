import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_PROFILE, type DataSource } from './source.ts';
import {
  GAME_COLUMNS,
  type Catalogue,
  type DateChange,
  type Game,
  type OverrideAction,
  type Overrides,
  type Profile,
  type ProfilePatch,
  type SentNotification,
  type Tracked,
} from './types.ts';

const PAGE = 1000; // PostgREST max_rows

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export function createSupabaseSource(db: SupabaseClient): DataSource {
  return {
    kind: 'supabase',

    async getCatalogue(): Promise<Catalogue> {
      const [genres, themes, platforms] = await Promise.all([
        db.from('genres').select('id,name,slug').order('name'),
        db.from('themes').select('id,name,slug').order('name'),
        db.from('platforms').select('id,name,slug,is_major').order('name'),
      ]);
      return { genres: must(genres), themes: must(themes), platforms: must(platforms) };
    },

    async getGames(): Promise<Game[]> {
      const out: Game[] = [];
      for (let from = 0; ; from += PAGE) {
        const rows = must(
          await db
            .from('games')
            .select(GAME_COLUMNS)
            .eq('in_window', true)
            .order('id')
            .range(from, from + PAGE - 1),
        ) as unknown as Game[];
        out.push(...rows.map((g) => ({ ...g, hype_score: Number(g.hype_score) })));
        if (rows.length < PAGE) return out;
      }
    },

    async getGamesByIds(ids: number[]): Promise<Game[]> {
      if (ids.length === 0) return [];
      const out: Game[] = [];
      for (let i = 0; i < ids.length; i += 200) {
        const rows = must(await db.from('games').select(GAME_COLUMNS).in('id', ids.slice(i, i + 200))) as unknown as Game[];
        out.push(...rows.map((g) => ({ ...g, hype_score: Number(g.hype_score) })));
      }
      return out;
    },

    async getProfile(userId: string): Promise<Profile> {
      const row = must(await db.from('profiles').select('*').eq('id', userId).maybeSingle()) as Profile | null;
      // The signup trigger creates the row; this fallback only covers a race right after signup.
      return row ?? { id: userId, ...DEFAULT_PROFILE };
    },

    async updateProfile(userId: string, patch: ProfilePatch): Promise<Profile> {
      return must(await db.from('profiles').update(patch).eq('id', userId).select('*').single()) as Profile;
    },

    async getOverrides(userId: string): Promise<Overrides> {
      const rows = must(await db.from('game_overrides').select('game_id,action').eq('user_id', userId)) as {
        game_id: number;
        action: OverrideAction;
      }[];
      return new Map(rows.map((r) => [r.game_id, r.action]));
    },

    async setOverride(userId: string, gameId: number, action: OverrideAction | null): Promise<void> {
      if (action === null) {
        must(await db.from('game_overrides').delete().eq('user_id', userId).eq('game_id', gameId));
      } else {
        must(await db.from('game_overrides').upsert({ user_id: userId, game_id: gameId, action }));
      }
    },

    async getTracked(userId: string): Promise<Tracked> {
      const rows = must(await db.from('tracked_games').select('game_id,created_at').eq('user_id', userId)) as {
        game_id: number;
        created_at: string;
      }[];
      return new Map(rows.map((r) => [r.game_id, r.created_at]));
    },

    async setTracked(userId: string, gameId: number, tracked: boolean): Promise<void> {
      if (tracked) must(await db.from('tracked_games').upsert({ user_id: userId, game_id: gameId }, { ignoreDuplicates: true }));
      else must(await db.from('tracked_games').delete().eq('user_id', userId).eq('game_id', gameId));
    },

    async getDateChanges(gameIds: number[], sinceIso: string): Promise<DateChange[]> {
      if (gameIds.length === 0) return [];
      return must(
        await db
          .from('release_date_changes')
          .select('id,game_id,old_date,old_precision,new_date,new_precision,detected_at')
          .in('game_id', gameIds)
          .gte('detected_at', sinceIso)
          .order('detected_at', { ascending: false }),
      ) as DateChange[];
    },

    async savePushSubscription(userId, s, timezone) {
      must(await db.from('push_subscriptions').upsert({ user_id: userId, ...s }, { onConflict: 'endpoint' }));
      must(await db.from('profiles').update({ timezone }).eq('id', userId));
    },

    async deletePushSubscription(endpoint) {
      must(await db.from('push_subscriptions').delete().eq('endpoint', endpoint));
    },

    async getSentNotifications(userId, sinceDate) {
      return must(
        await db.from('notifications_sent').select('game_id,kind,release_date').eq('user_id', userId).gte('release_date', sinceDate),
      ) as SentNotification[];
    },

    async recordNotifications(userId, rows) {
      if (!rows.length) return;
      must(
        await db
          .from('notifications_sent')
          .upsert(rows.map((r) => ({ user_id: userId, ...r })), { onConflict: 'user_id,game_id,kind,release_date', ignoreDuplicates: true }),
      );
    },

    async sendTestPush() {
      const { data, error } = await db.functions.invoke('send-notifications', { body: { test: true } });
      if (error) {
        // FunctionsHttpError carries the response; surface the function's own message.
        const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
        throw new Error(detail?.error ?? error.message);
      }
      return data as { devices: number; ok: number };
    },
  };
}
