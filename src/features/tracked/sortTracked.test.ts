import { describe, expect, it } from 'vitest';
import type { Game } from '@/data/types.ts';
import { sortTracked } from './sortTracked.ts';

let id = 1;
const g = (name: string, release_date: string | null, date_precision: Game['date_precision'], sort_date: string | null): Game => ({
  id: id++, name, slug: name, summary: null, cover_image_id: null, genre_ids: [], theme_ids: [], platform_ids: [],
  release_date, date_precision, sort_date, developer: null, publisher: null, video_ids: [], game_type: 'main_game',
  game_status: null, hypes: 0, follows: 0, hype_score: 0, igdb_url: null,
});

describe('sortTracked', () => {
  it('splits released from upcoming and orders each', () => {
    const games = [
      g('tba', null, 'tba', null),
      g('q1', '2027-01-01', 'quarter', '2027-03-31'),
      g('mar10', '2027-03-10', 'day', '2027-03-10'),
      g('old', '2026-11-01', 'day', '2026-11-01'),
      g('older', '2026-10-01', 'day', '2026-10-01'),
      g('feb', '2027-02-01', 'day', '2027-02-01'),
    ];
    const { upcoming, released } = sortTracked(games, '2027-01-05');
    expect(upcoming.map((x) => x.name)).toEqual(['feb', 'mar10', 'q1', 'tba']);
    expect(released.map((x) => x.name)).toEqual(['old', 'older']);
  });
});
