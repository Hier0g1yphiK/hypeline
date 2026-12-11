/**
 * Release date precision helpers. Pure TS, shared by sync, scripts and frontend.
 *
 * A vague date is never faked onto a specific day. Each release stores:
 *   release_date: the first day of its period (null for TBA)
 *   sort_date:    the last day of its period (null for TBA)
 * Sorting by sort_date puts "March 2027" after every exact March date, and "Q1 2027"
 * after all of March. TBA (null) goes at the very end.
 */
import type { DatePrecision } from './hype/score.ts';

export interface Period {
  precision: DatePrecision;
  /** YYYY-MM-DD or null */
  releaseDate: string | null;
  /** YYYY-MM-DD or null */
  sortDate: string | null;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m0: number, d: number) => new Date(Date.UTC(y, m0, d));

/**
 * Build a period from IGDB release-date parts.
 * @param precision the normalised precision
 * @param y year
 * @param m month 1–12 (day/month precision)
 * @param d day of month (day precision)
 * @param quarter 1–4 (quarter precision)
 */
export function periodFrom(
  precision: DatePrecision,
  parts: { y?: number | null; m?: number | null; d?: number | null; quarter?: number | null },
): Period {
  const { y, m, d, quarter } = parts;
  if (precision === 'tba' || !y) return { precision: 'tba', releaseDate: null, sortDate: null };

  switch (precision) {
    case 'day': {
      if (!m || !d) return periodFrom('month', parts);
      const day = iso(utc(y, m - 1, d));
      return { precision, releaseDate: day, sortDate: day };
    }
    case 'month':
      if (!m) return periodFrom('year', parts);
      return { precision, releaseDate: iso(utc(y, m - 1, 1)), sortDate: iso(utc(y, m, 0)) };
    case 'quarter': {
      if (!quarter || quarter < 1 || quarter > 4) return periodFrom('year', parts);
      const startM0 = (quarter - 1) * 3;
      return { precision, releaseDate: iso(utc(y, startM0, 1)), sortDate: iso(utc(y, startM0 + 3, 0)) };
    }
    case 'year':
      return { precision, releaseDate: iso(utc(y, 0, 1)), sortDate: iso(utc(y, 11, 31)) };
  }
}

/** Compare two periods: earlier end first, then the more precise one first, TBA last. */
export function comparePeriods(a: Period, b: Period): number {
  if (a.sortDate === b.sortDate) return PRECISION_RANK[a.precision] - PRECISION_RANK[b.precision];
  if (a.sortDate === null) return 1;
  if (b.sortDate === null) return -1;
  return a.sortDate < b.sortDate ? -1 : 1;
}

export const PRECISION_RANK: Record<DatePrecision, number> = { day: 0, month: 1, quarter: 2, year: 3, tba: 4 };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Human label: "5 Mar 2027", "Mar 2027", "Q1 2027", "2027", "TBA". */
export function formatPeriod(p: Pick<Period, 'precision' | 'releaseDate'>): string {
  if (p.precision === 'tba' || !p.releaseDate) return 'TBA';
  const [y, m, d] = p.releaseDate.split('-').map(Number) as [number, number, number];
  switch (p.precision) {
    case 'day':
      return `${d} ${MONTHS[m - 1]} ${y}`;
    case 'month':
      return `${MONTHS[m - 1]} ${y}`;
    case 'quarter':
      return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
    case 'year':
      return `${y}`;
  }
}

/** Rebuild a Period from a stored (release_date, precision) pair. */
export function periodFromStart(precision: DatePrecision | null, releaseDate: string | null): Period {
  if (!precision || precision === 'tba' || !releaseDate) return { precision: 'tba', releaseDate: null, sortDate: null };
  const [y, m, d] = releaseDate.split('-').map(Number) as [number, number, number];
  return periodFrom(precision, { y, m, d, quarter: Math.floor((m - 1) / 3) + 1 });
}
