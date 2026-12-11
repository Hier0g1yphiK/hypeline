import { describe, expect, it } from 'vitest';
import type { Game } from '@/data/types.ts';
import { addMonths, bucketMonth, lastMonthWithGames, monthGrid, parseYm } from './calendar.ts';

let id = 1;
const g = (release_date: string | null, date_precision: Game['date_precision'], hype_score = 60, name = `g${id}`): Game => ({
  id: id++, name, slug: name, summary: null, cover_image_id: null, genre_ids: [], theme_ids: [], platform_ids: [],
  release_date, date_precision, sort_date: release_date, developer: null, publisher: null, video_ids: [],
  game_type: 'main_game', game_status: null, hypes: 0, follows: 0, hype_score, igdb_url: null,
});

describe('monthGrid', () => {
  it('February 2027 starts on a Monday and fills exactly 4 weeks', () => {
    const w = monthGrid('2027-02');
    expect(w).toHaveLength(4);
    expect(w[0]![0]).toEqual({ iso: '2027-02-01', day: 1, inMonth: true });
    expect(w[3]![6]!.iso).toBe('2027-02-28');
  });

  it('pads with days from neighbouring months (Monday-first)', () => {
    const w = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
    expect(w[0]![0]).toEqual({ iso: '2026-11-30', day: 30, inMonth: false });
    expect(w[0]![1]!.iso).toBe('2026-12-01');
    expect(w.at(-1)!.at(-1)!.iso).toBe('2027-01-03');
    expect(w.every((wk) => wk.length === 7)).toBe(true);
  });

  it('a long month starting on Sunday needs 6 rows', () => {
    expect(monthGrid('2027-08')).toHaveLength(6); // 1 Aug 2027 is a Sunday
  });
});

describe('addMonths / parseYm', () => {
  it('rolls over years both ways', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2027-02', 14)).toBe('2028-04');
  });
  it('rejects junk', () => {
    expect(parseYm('2027-13')).toBeNull();
    expect(parseYm('nope')).toBeNull();
    expect(parseYm('2027-02')).toBe('2027-02');
  });
});

describe('bucketMonth', () => {
  const games = [
    g('2027-02-18', 'day', 70, 'Fable'),
    g('2027-02-18', 'day', 90, 'Big'),
    g('2027-02-03', 'day'),
    g('2027-03-01', 'day'), // next month
    g('2027-02-01', 'month', 65, 'Feb-ish'),
    g('2027-01-01', 'quarter', 80, 'Q1 game'),
    g('2027-04-01', 'quarter'), // Q2
    g('2027-01-01', 'year'),
    g(null, 'tba'),
  ];

  it('puts exact dates on days, sorted by hype', () => {
    const b = bucketMonth(games, '2027-02');
    expect([...b.byDay.keys()].sort()).toEqual(['2027-02-03', '2027-02-18']);
    expect(b.byDay.get('2027-02-18')!.map((x) => x.name)).toEqual(['Big', 'Fable']);
  });

  it('lists month and quarter precision separately, never on a day', () => {
    const b = bucketMonth(games, '2027-02');
    expect(b.month.map((x) => x.name)).toEqual(['Feb-ish']);
    expect(b.quarter.map((x) => x.name)).toEqual(['Q1 game']);
    expect(b.quarterLabel).toBe('Q1 2027');
  });

  it('a quarter game shows in each of its three months, and no others', () => {
    expect(bucketMonth(games, '2027-01').quarter.map((x) => x.name)).toEqual(['Q1 game']);
    expect(bucketMonth(games, '2027-03').quarter.map((x) => x.name)).toEqual(['Q1 game']);
    expect(bucketMonth(games, '2027-04').quarter.map((x) => x.name)).not.toContain('Q1 game');
  });
});

describe('lastMonthWithGames', () => {
  it('ignores year and TBA dates', () => {
    expect(lastMonthWithGames([g('2027-05-02', 'day'), g('2027-07-01', 'quarter'), g('2028-01-01', 'year'), g(null, 'tba')])).toBe('2027-07');
    expect(lastMonthWithGames([])).toBeNull();
  });
});
