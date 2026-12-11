/**
 * Month-calendar logic. Weeks start on Monday (EU).
 *
 * Exact-day releases go on their day. Vague ones are never forced onto a day:
 * month-precision games are listed as "sometime in <month>", and quarter-precision
 * ones appear under "sometime in Qn" in each of that quarter's three months.
 * Year and TBA dates don't belong to any month, so the calendar leaves them out.
 */
import type { Game } from '@/data/types.ts';

/** "2027-02" */
export type YearMonth = string;

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => d.toISOString().slice(0, 10);

export const ymOf = (iso: string): YearMonth => iso.slice(0, 7);

export function parseYm(ym: string | null | undefined): YearMonth | null {
  if (!ym || !/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return null;
  return ym;
}

export function addMonths(ym: YearMonth, n: number): YearMonth {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function monthLabel(ym: YearMonth): { month: string; year: string } {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return { month: MONTHS[m - 1]!, year: String(y) };
}

export interface CalendarDay {
  iso: string;
  day: number;
  inMonth: boolean;
}

/** Full weeks (Mon–Sun) covering the month: 4 to 6 rows of 7 days. */
export function monthGrid(ym: YearMonth): CalendarDay[][] {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;

  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < cells; i++) {
    const d = new Date(Date.UTC(y, m - 1, 1 - offset + i));
    if (i % 7 === 0) weeks.push([]);
    weeks.at(-1)!.push({ iso: isoOf(d), day: d.getUTCDate(), inMonth: d.getUTCMonth() === m - 1 });
  }
  return weeks;
}

export interface MonthBuckets {
  /** Exact-day releases keyed by YYYY-MM-DD, each list sorted by hype (desc). */
  byDay: Map<string, Game[]>;
  /** Month-precision releases in this month. */
  month: Game[];
  /** Quarter-precision releases whose quarter contains this month. */
  quarter: Game[];
  /** Label for the quarter bucket, e.g. "Q1 2027". */
  quarterLabel: string;
}

const byHype = (a: Game, b: Game) => b.hype_score - a.hype_score || a.name.localeCompare(b.name);

export function bucketMonth(games: readonly Game[], ym: YearMonth): MonthBuckets {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const q = Math.floor((m - 1) / 3) + 1;
  const qStart = `${y}-${pad((q - 1) * 3 + 1)}`;

  const byDay = new Map<string, Game[]>();
  const month: Game[] = [];
  const quarter: Game[] = [];
  for (const g of games) {
    if (!g.release_date) continue;
    const gYm = ymOf(g.release_date);
    if (g.date_precision === 'day' && gYm === ym) {
      const list = byDay.get(g.release_date) ?? [];
      list.push(g);
      byDay.set(g.release_date, list);
    } else if (g.date_precision === 'month' && gYm === ym) {
      month.push(g);
    } else if (g.date_precision === 'quarter' && gYm === qStart) {
      quarter.push(g);
    }
  }
  for (const list of byDay.values()) list.sort(byHype);
  month.sort(byHype);
  quarter.sort(byHype);
  return { byDay, month, quarter, quarterLabel: `Q${q} ${y}` };
}

/** Last month (YYYY-MM) that has any dated release, or null. */
export function lastMonthWithGames(games: readonly Game[]): YearMonth | null {
  let max: string | null = null;
  for (const g of games) {
    if (g.date_precision === 'year' || g.date_precision === 'tba' || !g.release_date) continue;
    const ym = ymOf(g.release_date);
    if (!max || ym > max) max = ym;
  }
  return max;
}
