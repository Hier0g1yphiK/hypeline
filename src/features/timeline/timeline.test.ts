import { describe, expect, it } from 'vitest';
import type { Game } from '@/data/types.ts';
import { buildTimeline, filterGames, localToday, type TimelineFilters } from './timeline.ts';

let nextId = 1;
function game(over: Partial<Game>): Game {
  return {
    id: nextId++, name: 'G', slug: 'g', summary: null, cover_image_id: null,
    genre_ids: [12], theme_ids: [], platform_ids: [6], release_date: '2027-03-05', date_precision: 'day',
    sort_date: '2027-03-05', developer: null, publisher: null, video_ids: [], game_type: 'main_game',
    game_status: null, hypes: 0, follows: 0, hype_score: 70, igdb_url: null, ...over,
  };
}

const filters = (over: Partial<TimelineFilters> = {}): TimelineFilters => ({
  tier: 'notable', genreIds: null, platformIds: null, overrides: new Map(), today: '2027-01-01', ...over,
});

describe('filterGames', () => {
  it('applies the tier threshold', () => {
    const low = game({ hype_score: 55 });
    expect(filterGames([low], filters({ tier: 'notable' }))).toEqual([]);
    expect(filterGames([low], filters({ tier: 'everything' }))).toEqual([low]);
  });

  it('matches any selected genre; empty or null selection means all', () => {
    const rpg = game({ genre_ids: [12] });
    const shooter = game({ genre_ids: [5] });
    expect(filterGames([rpg, shooter], filters({ genreIds: new Set([12]) }))).toEqual([rpg]);
    expect(filterGames([rpg, shooter], filters({ genreIds: new Set() }))).toHaveLength(2);
  });

  it('matches any selected platform; games with no platform data are kept', () => {
    const pc = game({ platform_ids: [6] });
    const ps5 = game({ platform_ids: [167] });
    const unknown = game({ platform_ids: [] });
    expect(filterGames([pc, ps5, unknown], filters({ platformIds: new Set([167]) }))).toEqual([ps5, unknown]);
  });

  it('pin bypasses tier and genre filters; hide always hides', () => {
    const pinned = game({ hype_score: 1, genre_ids: [99] });
    const hidden = game({ hype_score: 200 });
    const out = filterGames([pinned, hidden], filters({
      genreIds: new Set([12]),
      overrides: new Map([[pinned.id, 'pin'], [hidden.id, 'hide']]),
    }));
    expect(out).toEqual([pinned]);
  });

  it('drops games whose period has passed', () => {
    expect(filterGames([game({ sort_date: '2026-12-31' })], filters())).toEqual([]);
    expect(filterGames([game({ release_date: null, sort_date: null, date_precision: 'tba', hype_score: 200 })], filters())).toHaveLength(1);
  });
});

describe('buildTimeline', () => {
  it('orders months, then vague buckets at the end of their period, TBA last', () => {
    const games = [
      game({ name: 'tba', release_date: null, sort_date: null, date_precision: 'tba' }),
      game({ name: 'year', release_date: '2027-01-01', sort_date: '2027-12-31', date_precision: 'year' }),
      game({ name: 'q4', release_date: '2027-10-01', sort_date: '2027-12-31', date_precision: 'quarter' }),
      game({ name: 'dec', release_date: '2027-12-10', sort_date: '2027-12-10' }),
      game({ name: 'q1', release_date: '2027-01-01', sort_date: '2027-03-31', date_precision: 'quarter' }),
      game({ name: 'mar-month', release_date: '2027-03-01', sort_date: '2027-03-31', date_precision: 'month' }),
      game({ name: 'mar-5', release_date: '2027-03-05', sort_date: '2027-03-05' }),
      game({ name: 'feb', release_date: '2027-02-14', sort_date: '2027-02-14' }),
    ];
    const sections = buildTimeline(games);
    expect(sections.map((s) => s.label)).toEqual(['February 2027', 'March 2027', 'Q1 2027', 'December 2027', 'Q4 2027', '2027', 'TBA']);
    expect(sections[1]!.games.map((g) => g.name)).toEqual(['mar-5', 'mar-month']);
  });

  it('sorts exact days by date within a month and vague buckets by hype', () => {
    const s = buildTimeline([
      game({ name: 'late', release_date: '2027-03-20', sort_date: '2027-03-20', hype_score: 99 }),
      game({ name: 'early', release_date: '2027-03-02', sort_date: '2027-03-02', hype_score: 60 }),
      game({ name: 'y-low', release_date: '2027-01-01', sort_date: '2027-12-31', date_precision: 'year', hype_score: 60 }),
      game({ name: 'y-high', release_date: '2027-01-01', sort_date: '2027-12-31', date_precision: 'year', hype_score: 90 }),
    ]);
    expect(s[0]!.games.map((g) => g.name)).toEqual(['early', 'late']);
    expect(s[1]!.games.map((g) => g.name)).toEqual(['y-high', 'y-low']);
  });
});

describe('localToday', () => {
  it('formats the local calendar date', () => {
    expect(localToday(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });
});
