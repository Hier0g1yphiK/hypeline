import type { Game } from '@/data/types.ts';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const parts = (iso: string) => iso.split('-').map(Number) as [number, number, number];

/** Whole days from `today` to `date` (both YYYY-MM-DD). */
export function daysUntil(date: string, today: string): number {
  const [y1, m1, d1] = parts(today);
  const [y2, m2, d2] = parts(date);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Compact date for a card: "Thu 5 Mar", "Mar · day TBC", "Q3 2027", "2027", "TBA". */
export function cardDate(g: Pick<Game, 'release_date' | 'date_precision'>): string {
  if (!g.release_date || g.date_precision === 'tba') return 'TBA';
  const [y, m, d] = parts(g.release_date);
  switch (g.date_precision) {
    case 'day':
      return `${WEEKDAY_SHORT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTH_SHORT[m - 1]}`;
    case 'month':
      return `${MONTH_SHORT[m - 1]} · day TBC`;
    case 'quarter':
      return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
    case 'year':
      return `${y}`;
  }
}

/** "Today", "Tomorrow", "in 6 days", or null when far off / not an exact day. */
export function soonLabel(g: Pick<Game, 'release_date' | 'date_precision'>, today: string): string | null {
  if (g.date_precision !== 'day' || !g.release_date) return null;
  const n = daysUntil(g.release_date, today);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n > 1 && n <= 14) return `in ${n} days`;
  return null;
}

export interface Countdown {
  /** Big number or word: "12", "Today", "Out", "~3" */
  value: string;
  /** Unit under/after it: "days", "now", "months", "" */
  unit: string;
  /** Compact form for tight spaces and the macOS tray: "12d", "Today", "~3mo" */
  short: string;
}

/**
 * Countdown to a release. Exact dates count days; month/quarter dates give an
 * approximate month count to the start of the period; year/TBA dates have none.
 */
export function countdown(g: Pick<Game, 'release_date' | 'date_precision' | 'sort_date'>, today: string): Countdown | null {
  if (!g.release_date || !g.sort_date || g.date_precision === 'tba' || g.date_precision === 'year') return null;
  if (g.date_precision === 'day') {
    const n = daysUntil(g.release_date, today);
    if (n < 0) return { value: 'Out', unit: 'now', short: 'Out' };
    if (n === 0) return { value: 'Today', unit: '', short: 'Today' };
    return { value: String(n), unit: n === 1 ? 'day' : 'days', short: `${n}d` };
  }
  // month / quarter
  if (g.sort_date < today) return { value: 'Out', unit: 'now', short: 'Out' };
  if (g.release_date <= today) return { value: 'Any', unit: 'day now', short: 'Soon' };
  const months = Math.max(1, Math.round(daysUntil(g.release_date, today) / 30.4));
  return { value: `~${months}`, unit: months === 1 ? 'month' : 'months', short: `~${months}mo` };
}

/** Long date for detail pages: "Friday 18 February 2027", "February 2027", "Q3 2027", "2027", "TBA". */
export function longDate(g: Pick<Game, 'release_date' | 'date_precision'>): string {
  if (!g.release_date || g.date_precision === 'tba') return 'Release date TBA';
  const [y, m, day] = parts(g.release_date);
  switch (g.date_precision) {
    case 'day':
      return `${WEEKDAY_LONG[new Date(Date.UTC(y, m - 1, day)).getUTCDay()]} ${day} ${MONTH_LONG[m - 1]} ${y}`;
    case 'month':
      return `${MONTH_LONG[m - 1]} ${y}`;
    case 'quarter':
      return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
    case 'year':
      return String(y);
  }
}
