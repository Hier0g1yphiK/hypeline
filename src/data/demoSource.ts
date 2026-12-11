import { DEFAULT_PROFILE, type DataSource } from './source.ts';
import type { Catalogue, DateChange, Game, OverrideAction, Overrides, Profile, SentNotification } from './types.ts';

interface DemoData extends Catalogue {
  generated_at: string;
  games: Game[];
}

const PROFILE_KEY = 'hypeline.demo.profile';
const OVERRIDES_KEY = 'hypeline.demo.overrides';
const TRACKED_KEY = 'hypeline.demo.tracked';
/** Demo has no sync, so no real date changes. Tests/dev can seed some under this key. */
const CHANGES_KEY = 'hypeline.demo.dateChanges';
const SENT_KEY = 'hypeline.demo.notificationsSent';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable (private mode): demo state just won't persist */
  }
}

export function createDemoSource(): DataSource {
  let data: Promise<DemoData> | null = null;
  const load = () =>
    (data ??= fetch('/demo-data.json').then((r) => {
      if (!r.ok) throw new Error('Demo data missing. Run `npm run export:demo` (needs IGDB credentials in .env).');
      return r.json() as Promise<DemoData>;
    }));

  return {
    kind: 'demo',
    async getCatalogue() {
      const d = await load();
      return { genres: d.genres, themes: d.themes ?? [], platforms: d.platforms };
    },
    async getGames() {
      return (await load()).games;
    },
    async getGamesByIds(ids) {
      const want = new Set(ids);
      return (await load()).games.filter((g) => want.has(g.id));
    },
    async getProfile(userId) {
      return { ...DEFAULT_PROFILE, ...readJson<Partial<Profile>>(PROFILE_KEY, {}), id: userId };
    },
    async updateProfile(userId, patch) {
      const next = { ...(await this.getProfile(userId)), ...patch };
      writeJson(PROFILE_KEY, next);
      return next;
    },
    async getOverrides(): Promise<Overrides> {
      return new Map(readJson<[number, OverrideAction][]>(OVERRIDES_KEY, []));
    },
    async setOverride(_userId, gameId, action) {
      const m = await this.getOverrides(_userId);
      if (action === null) m.delete(gameId);
      else m.set(gameId, action);
      writeJson(OVERRIDES_KEY, [...m]);
    },
    async getTracked() {
      return new Map(readJson<[number, string][]>(TRACKED_KEY, []));
    },
    async setTracked(_userId, gameId, tracked) {
      const m = await this.getTracked(_userId);
      if (tracked) m.set(gameId, m.get(gameId) ?? new Date().toISOString());
      else m.delete(gameId);
      writeJson(TRACKED_KEY, [...m]);
    },
    async getDateChanges(gameIds, sinceIso) {
      const want = new Set(gameIds);
      return readJson<DateChange[]>(CHANGES_KEY, [])
        .filter((c) => want.has(c.game_id) && c.detected_at >= sinceIso)
        .sort((a, b) => b.detected_at.localeCompare(a.detected_at));
    },
    async savePushSubscription() {
      throw new Error('Notifications need the Supabase backend; not available in demo mode.');
    },
    async deletePushSubscription() {},
    async getSentNotifications(_userId, sinceDate) {
      return readJson<SentNotification[]>(SENT_KEY, []).filter((r) => r.release_date >= sinceDate);
    },
    async recordNotifications(_userId, rows) {
      const all = readJson<SentNotification[]>(SENT_KEY, []);
      const key = (r: SentNotification) => `${r.game_id}|${r.kind}|${r.release_date}`;
      const seen = new Set(all.map(key));
      writeJson(SENT_KEY, [...all, ...rows.filter((r) => !seen.has(key(r)))]);
    },
    async sendTestPush() {
      throw new Error('Notifications need the Supabase backend; not available in demo mode.');
    },
  };
}
