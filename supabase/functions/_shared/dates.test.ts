import { describe, expect, it } from 'vitest';
import { comparePeriods, formatPeriod, periodFrom } from './dates.ts';

describe('periodFrom', () => {
  it('exact day', () => {
    expect(periodFrom('day', { y: 2027, m: 3, d: 5 })).toEqual({ precision: 'day', releaseDate: '2027-03-05', sortDate: '2027-03-05' });
  });
  it('month → last day of month (handles leap years)', () => {
    expect(periodFrom('month', { y: 2028, m: 2 }).sortDate).toBe('2028-02-29');
  });
  it('quarter', () => {
    expect(periodFrom('quarter', { y: 2027, quarter: 3 })).toEqual({ precision: 'quarter', releaseDate: '2027-07-01', sortDate: '2027-09-30' });
  });
  it('year', () => {
    expect(periodFrom('year', { y: 2027 }).sortDate).toBe('2027-12-31');
  });
  it('degrades gracefully when parts are missing', () => {
    expect(periodFrom('day', { y: 2027, m: 4 }).precision).toBe('month');
    expect(periodFrom('month', { y: 2027 }).precision).toBe('year');
    expect(periodFrom('year', {}).precision).toBe('tba');
  });
});

describe('comparePeriods', () => {
  it('orders exact < month < quarter < year < TBA within a period', () => {
    const items = [
      periodFrom('tba', {}),
      periodFrom('year', { y: 2027 }),
      periodFrom('quarter', { y: 2027, quarter: 1 }),
      periodFrom('month', { y: 2027, m: 3 }),
      periodFrom('day', { y: 2027, m: 3, d: 31 }),
      periodFrom('day', { y: 2027, m: 3, d: 2 }),
    ];
    expect(items.sort(comparePeriods).map(formatPeriod)).toEqual([
      '2 Mar 2027', '31 Mar 2027', 'Mar 2027', 'Q1 2027', '2027', 'TBA',
    ]);
  });
});
