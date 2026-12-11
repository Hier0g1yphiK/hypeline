import { describe, expect, it } from 'vitest';
import { chooseRelease, precisionFromFormat, type IgdbReleaseDate } from './normalize.ts';

const lookups = {
  dateFormats: new Map([[0, 'YYYYMMDD'], [1, 'YYYYMM'], [2, 'YYYY'], [5, 'YYYYQ3'], [7, 'TBD']]),
  regions: new Map([[1, 'europe'], [2, 'north_america'], [8, 'worldwide']]),
};
const ts = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;
const TODAY = '2026-12-11';

describe('precisionFromFormat', () => {
  it.each([
    ['YYYYMMDD', 'day'], ['YYYYMM', 'month'], ['YYYYMMMMDD', 'day'], ['YYYY', 'year'], ['YYYYQ2', 'quarter'], ['TBD', 'tba'],
  ])('%s → %s', (f, p) => expect(precisionFromFormat(f)?.precision).toBe(p));
  it('extracts the quarter', () => expect(precisionFromFormat('YYYYQ4')?.quarter).toBe(4));
  it('returns null for unknown formats', () => expect(precisionFromFormat('???')).toBeNull());
});

describe('chooseRelease', () => {
  it('prefers EU over other regions even if NA is earlier', () => {
    const dates: IgdbReleaseDate[] = [
      { date: ts('2027-03-01'), date_format: 0, release_region: 2 },
      { date: ts('2027-03-05'), date_format: 0, release_region: 1 },
    ];
    expect(chooseRelease(dates, lookups, TODAY).releaseDate).toBe('2027-03-05');
  });

  it('falls back to worldwide, then any region', () => {
    expect(chooseRelease([{ date: ts('2027-04-02'), date_format: 0, release_region: 8 }, { date: ts('2027-01-01'), date_format: 0, release_region: 2 }], lookups, TODAY).releaseDate).toBe('2027-04-02');
    expect(chooseRelease([{ date: ts('2027-01-01'), date_format: 0, release_region: 2 }], lookups, TODAY).releaseDate).toBe('2027-01-01');
  });

  it('an exact date beats a vague year on another platform', () => {
    const dates: IgdbReleaseDate[] = [
      { y: 2027, date: ts('2027-12-31'), date_format: 2, release_region: 1 },
      { date: ts('2027-06-10'), date_format: 0, release_region: 1 },
    ];
    expect(chooseRelease(dates, lookups, TODAY)).toMatchObject({ precision: 'day', releaseDate: '2027-06-10' });
  });

  it('keeps quarter precision without faking a day', () => {
    expect(chooseRelease([{ y: 2027, date: ts('2027-09-30'), date_format: 5, release_region: 1 }], lookups, TODAY))
      .toEqual({ precision: 'quarter', releaseDate: '2027-07-01', sortDate: '2027-09-30' });
  });

  it('skips past dates (e.g. an old platform) in favour of the upcoming one', () => {
    const dates: IgdbReleaseDate[] = [
      { date: ts('2025-05-01'), date_format: 0, release_region: 1 },
      { date: ts('2027-02-14'), date_format: 0, release_region: 1 },
    ];
    expect(chooseRelease(dates, lookups, TODAY).releaseDate).toBe('2027-02-14');
  });

  it('a past EU early-access date does not hide an upcoming release in another region', () => {
    const dates: IgdbReleaseDate[] = [
      { date: ts('2023-11-22'), date_format: 0, release_region: 1 },
      { date: ts('2027-06-01'), date_format: 0, release_region: 2 },
    ];
    expect(chooseRelease(dates, lookups, TODAY).releaseDate).toBe('2027-06-01');
  });

  it('prefers a dated release elsewhere over an EU "TBD"', () => {
    const dates: IgdbReleaseDate[] = [
      { date_format: 7, release_region: 1 },
      { date: ts('2027-03-01'), date_format: 0, release_region: 2 },
    ];
    expect(chooseRelease(dates, lookups, TODAY).releaseDate).toBe('2027-03-01');
  });

  it('returns the latest past date when everything is released (caller drops it)', () => {
    const dates: IgdbReleaseDate[] = [
      { date: ts('2021-01-01'), date_format: 0, release_region: 1 },
      { date: ts('2024-05-05'), date_format: 0, release_region: 2 },
    ];
    expect(chooseRelease(dates, lookups, TODAY).releaseDate).toBe('2024-05-05');
  });

  it('no dates or TBD → TBA', () => {
    expect(chooseRelease([], lookups, TODAY).precision).toBe('tba');
    expect(chooseRelease([{ date_format: 7, release_region: 1 }], lookups, TODAY).precision).toBe('tba');
  });
});
