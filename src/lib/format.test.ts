import { describe, expect, it } from 'vitest';
import { countdown, longDate } from './format.ts';

const T = '2027-01-10';

describe('countdown', () => {
  it('exact dates count days', () => {
    expect(countdown({ release_date: '2027-01-22', sort_date: '2027-01-22', date_precision: 'day' }, T)).toEqual({ value: '12', unit: 'days', short: '12d' });
    expect(countdown({ release_date: '2027-01-11', sort_date: '2027-01-11', date_precision: 'day' }, T)?.unit).toBe('day');
    expect(countdown({ release_date: T, sort_date: T, date_precision: 'day' }, T)?.short).toBe('Today');
    expect(countdown({ release_date: '2027-01-02', sort_date: '2027-01-02', date_precision: 'day' }, T)?.short).toBe('Out');
  });

  it('month and quarter dates are approximate', () => {
    expect(countdown({ release_date: '2027-04-01', sort_date: '2027-06-30', date_precision: 'quarter' }, T)?.short).toBe('~3mo');
    expect(countdown({ release_date: '2027-01-01', sort_date: '2027-01-31', date_precision: 'month' }, T)?.short).toBe('Soon');
  });

  it('year and TBA have no countdown', () => {
    expect(countdown({ release_date: '2027-01-01', sort_date: '2027-12-31', date_precision: 'year' }, T)).toBeNull();
    expect(countdown({ release_date: null, sort_date: null, date_precision: 'tba' }, T)).toBeNull();
  });
});

describe('longDate', () => {
  it('formats each precision', () => {
    expect(longDate({ release_date: '2027-02-18', date_precision: 'day' })).toBe('Thursday 18 February 2027');
    expect(longDate({ release_date: '2027-07-01', date_precision: 'quarter' })).toBe('Q3 2027');
    expect(longDate({ release_date: null, date_precision: 'tba' })).toBe('Release date TBA');
  });
});
