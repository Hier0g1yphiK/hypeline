/**
 * Turns a raw release_date_changes row into something a human cares about:
 * "Delayed 3 months", "Moved up 2 weeks", "Date announced", "Now TBA".
 */
import { formatPeriod, periodFromStart, PRECISION_RANK } from '@shared/dates.ts';
import type { DateChange } from '@/data/types.ts';
import { daysUntil } from '@/lib/format.ts';

export type ChangeKind = 'delayed' | 'earlier' | 'dated' | 'vaguer' | 'tba';

export interface DescribedChange {
  kind: ChangeKind;
  /** "Q3 2027" */
  from: string;
  /** "14 Aug 2027" */
  to: string;
  /** "Delayed 3 months", "Moved up 12 days", "Date announced", … */
  headline: string;
}

/** "12 days", "3 weeks", "4 months", "1 year" */
export function humanSpan(days: number): string {
  const d = Math.abs(days);
  if (d < 14) return `${d} day${d === 1 ? '' : 's'}`;
  if (d < 60) return `${Math.round(d / 7)} weeks`;
  if (d < 365) {
    const m = Math.round(d / 30.4);
    return `${m} month${m === 1 ? '' : 's'}`;
  }
  const y = Math.round((d / 365) * 10) / 10;
  return `${y} year${y === 1 ? '' : 's'}`;
}

export function describeChange(c: Pick<DateChange, 'old_date' | 'old_precision' | 'new_date' | 'new_precision'>): DescribedChange {
  const before = periodFromStart(c.old_precision, c.old_date);
  const after = periodFromStart(c.new_precision, c.new_date);
  const from = formatPeriod(before);
  const to = formatPeriod(after);

  if (after.sortDate === null) return { kind: 'tba', from, to, headline: 'Date pulled: now TBA' };
  if (before.sortDate === null) return { kind: 'dated', from, to, headline: 'Release date announced' };

  // Firmed up inside the old window (e.g. "Q3 2027" → "14 Aug 2027"): not a delay.
  const morePrecise = PRECISION_RANK[after.precision] < PRECISION_RANK[before.precision];
  const withinOld = after.releaseDate! >= before.releaseDate! && after.sortDate <= before.sortDate;
  if (morePrecise && withinOld) return { kind: 'dated', from, to, headline: 'Exact date announced' };

  // Compare ends of periods: a later end means a longer wait. Positive = later.
  const delta = daysUntil(after.sortDate, before.sortDate);
  if (delta > 0) return { kind: 'delayed', from, to, headline: `Delayed ${humanSpan(delta)}` };
  if (delta < 0) return { kind: 'earlier', from, to, headline: `Moved up ${humanSpan(delta)}` };
  return { kind: 'vaguer', from, to, headline: 'Date made less specific' };
}
