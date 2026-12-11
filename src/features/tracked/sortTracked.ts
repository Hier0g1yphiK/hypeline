import { comparePeriods } from '@shared/dates.ts';
import type { Game } from '@/data/types.ts';

const period = (g: Game) => ({ precision: g.date_precision, releaseDate: g.release_date, sortDate: g.sort_date });

/**
 * Upcoming: soonest first (by end of period, exact dates before vague, TBA last).
 * Released: whose period has fully passed, most recent first.
 */
export function sortTracked(games: Game[], today: string): { upcoming: Game[]; released: Game[] } {
  const released = games.filter((g) => g.sort_date !== null && g.sort_date < today);
  const upcoming = games.filter((g) => !released.includes(g));
  upcoming.sort((a, b) => comparePeriods(period(a), period(b)) || a.name.localeCompare(b.name));
  released.sort((a, b) => (b.sort_date ?? '').localeCompare(a.sort_date ?? ''));
  return { upcoming, released };
}
