import { describe, expect, it } from 'vitest';
import { describeChange, humanSpan } from './changes.ts';

const change = (old_date: string | null, old_precision: any, new_date: string | null, new_precision: any) =>
  describeChange({ old_date, old_precision, new_date, new_precision });

describe('describeChange', () => {
  it('a later exact date is a delay', () => {
    const d = change('2027-05-26', 'day', '2027-11-19', 'day');
    expect(d).toMatchObject({ kind: 'delayed', from: '26 May 2027', to: '19 Nov 2027', headline: 'Delayed 6 months' });
  });

  it('an earlier date is moved up', () => {
    expect(change('2027-03-20', 'day', '2027-03-06', 'day')).toMatchObject({ kind: 'earlier', headline: 'Moved up 2 weeks' });
  });

  it('firming up inside the old window is "date announced", not a delay', () => {
    expect(change('2027-07-01', 'quarter', '2027-08-14', 'day')).toMatchObject({ kind: 'dated', from: 'Q3 2027', to: '14 Aug 2027' });
    expect(change('2027-01-01', 'year', '2027-03-01', 'month')).toMatchObject({ kind: 'dated' });
  });

  it('firming up OUTSIDE the old window is a delay', () => {
    expect(change('2027-07-01', 'quarter', '2027-10-02', 'day').kind).toBe('delayed');
  });

  it('TBA transitions', () => {
    expect(change(null, 'tba', '2027-06-01', 'day').kind).toBe('dated');
    expect(change('2027-06-01', 'day', null, 'tba').kind).toBe('tba');
  });

  it('becoming vaguer with a later end counts as a delay (people wait longer)', () => {
    expect(change('2027-03-05', 'day', '2027-01-01', 'quarter').kind).toBe('delayed');
  });
});

describe('humanSpan', () => {
  it.each([
    [1, '1 day'], [10, '10 days'], [21, '3 weeks'], [90, '3 months'], [31, '4 weeks'], [400, '1.1 years'], [-21, '3 weeks'],
  ])('%i → %s', (d, s) => expect(humanSpan(d)).toBe(s));
});
