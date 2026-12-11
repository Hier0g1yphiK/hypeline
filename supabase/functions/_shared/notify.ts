/**
 * Release reminders: decides which push notifications a user should get right now.
 * Pure, so the hourly send-notifications function stays thin and this stays tested.
 *
 * Rules
 *  - Only exact-day releases (a "Q3" game has no day to remind about).
 *  - Sent from SEND_HOUR in the user's own time zone; the cron runs hourly, so the
 *    first run after 9:00 local picks it up.
 *  - "week_before": the release is 1–7 days away. Fires once per release date, so
 *    tracking a game 3 days out still gets you an "in 3 days" heads-up.
 *  - "day_of": the release is today.
 *  - Dedupe key includes the release date: if a game is delayed, you're reminded
 *    again for the new date.
 *  - Several games of the same kind are combined into one notification.
 */
import type { PushPayload } from './webpush.ts';

export type NotifyKind = 'week_before' | 'day_of';

export const SEND_HOUR = 9;
export const WEEK_BEFORE_MAX_DAYS = 7;

export interface NotifyGame {
  id: number;
  name: string;
  release_date: string | null;
  date_precision: string;
  /** Short labels, e.g. ["PC", "PS5"]. */
  platforms?: string[];
}

export interface NotifyInput {
  /** User's local date, YYYY-MM-DD. */
  localDate: string;
  /** User's local hour, 0–23. */
  localHour: number;
  weekBefore: boolean;
  dayOf: boolean;
  games: NotifyGame[];
  /** Keys from sentKey() already in notifications_sent. */
  alreadySent: Set<string>;
}

export interface PlannedNotification {
  payload: PushPayload;
  /** Rows to record in notifications_sent once delivered. */
  records: { gameId: number; kind: NotifyKind; releaseDate: string }[];
}

export const sentKey = (gameId: number, kind: NotifyKind, releaseDate: string) => `${gameId}|${kind}|${releaseDate}`;

export function daysBetween(fromIso: string, toIso: string): number {
  const t = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(toIso) - t(fromIso)) / 86_400_000);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
};

const when = (days: number) => (days === 1 ? 'tomorrow' : `in ${days} days`);

function listNames(names: string[], max = 3): string {
  if (names.length <= max) return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

export function planNotifications(input: NotifyInput): PlannedNotification[] {
  if (input.localHour < SEND_HOUR) return [];

  const dayOf: NotifyGame[] = [];
  const weekBefore: { game: NotifyGame; days: number }[] = [];
  for (const g of input.games) {
    if (g.date_precision !== 'day' || !g.release_date) continue;
    const days = daysBetween(input.localDate, g.release_date);
    if (days === 0 && input.dayOf && !input.alreadySent.has(sentKey(g.id, 'day_of', g.release_date))) dayOf.push(g);
    if (days >= 1 && days <= WEEK_BEFORE_MAX_DAYS && input.weekBefore && !input.alreadySent.has(sentKey(g.id, 'week_before', g.release_date))) {
      weekBefore.push({ game: g, days });
    }
  }

  const out: PlannedNotification[] = [];

  if (dayOf.length === 1) {
    const g = dayOf[0]!;
    out.push({
      payload: {
        title: `${g.name} is out today`,
        body: g.platforms?.length ? `Available on ${g.platforms.join(', ')}.` : 'Release day for a game you track.',
        url: `/game/${g.id}`,
        tag: `day_of-${g.id}`,
      },
      records: [{ gameId: g.id, kind: 'day_of', releaseDate: g.release_date! }],
    });
  } else if (dayOf.length > 1) {
    out.push({
      payload: {
        title: `${dayOf.length} games you track are out today`,
        body: listNames(dayOf.map((g) => g.name)),
        url: '/tracked',
        tag: `day_of-${input.localDate}`,
      },
      records: dayOf.map((g) => ({ gameId: g.id, kind: 'day_of' as const, releaseDate: g.release_date! })),
    });
  }

  weekBefore.sort((a, b) => a.days - b.days || a.game.name.localeCompare(b.game.name));
  if (weekBefore.length === 1) {
    const { game: g, days } = weekBefore[0]!;
    out.push({
      payload: {
        title: `${g.name} is out ${when(days)}`,
        body: `Releases ${days === 1 ? 'tomorrow' : 'on ' + weekday(g.release_date!)}${g.platforms?.length ? ` on ${g.platforms.join(', ')}` : ''}.`,
        url: `/game/${g.id}`,
        tag: `week_before-${g.id}`,
      },
      records: [{ gameId: g.id, kind: 'week_before', releaseDate: g.release_date! }],
    });
  } else if (weekBefore.length > 1) {
    out.push({
      payload: {
        title: `${weekBefore.length} games you track are out this week`,
        body: listNames(weekBefore.map(({ game, days }) => `${game.name} (${days === 1 ? 'tomorrow' : weekday(game.release_date!).slice(0, 3)})`)),
        url: '/tracked',
        tag: `week_before-${input.localDate}`,
      },
      records: weekBefore.map(({ game }) => ({ gameId: game.id, kind: 'week_before' as const, releaseDate: game.release_date! })),
    });
  }

  return out;
}

/** Local date and hour in an IANA time zone. Unknown zones fall back to UTC. */
export function localClock(timeZone: string, now = new Date()): { date: string; hour: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  } catch {
    return localClock('UTC', now);
  }
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}
