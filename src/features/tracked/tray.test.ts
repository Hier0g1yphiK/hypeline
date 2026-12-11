import { describe, expect, it } from 'vitest';
import type { Game } from '@/data/types.ts';
import { trayModel, trayName } from './tray.ts';

let id = 1;
const g = (name: string, release_date: string | null, date_precision: Game['date_precision'], sort_date = release_date): Game => ({
  id: id++, name, slug: name, summary: null, cover_image_id: null, genre_ids: [], theme_ids: [], platform_ids: [],
  release_date, date_precision, sort_date, developer: null, publisher: null, video_ids: [], game_type: 'main_game',
  game_status: null, hypes: 0, follows: 0, hype_score: 0, igdb_url: null,
});

describe('trayName', () => {
  it('keeps short names, drops subtitles, then truncates', () => {
    expect(trayName('GTA VI')).toBe('GTA VI');
    expect(trayName('Intergalactic: The Heretic Prophet')).toBe('Intergalactic');
    expect(trayName('The Elder Scrolls VI and Something Long')).toBe('The Elder Scrolls…');
  });
});

describe('trayModel', () => {
  const today = '2027-02-06';

  it('titles the next exact-date release with a day countdown', () => {
    const m = trayModel([g('Q2 thing', '2027-04-01', 'quarter', '2027-06-30'), g('Fable', '2027-02-18', 'day'), g('GTA VI', '2027-05-26', 'day')], today);
    expect(m.title).toBe('Fable · 12d');
    expect(m.releases.map((r) => r.label)).toEqual(['Fable: Thu 18 Feb (12d)', 'GTA VI: Wed 26 May (109d)', 'Q2 thing: Q2 2027 (~2mo)']);
  });

  it('falls back to an approximate countdown when nothing has an exact date', () => {
    expect(trayModel([g('Vague', '2027-05-01', 'month', '2027-05-31')], today).title).toBe('Vague · ~3mo');
  });

  it('release day says Today; released and TBA games stay out of the title', () => {
    expect(trayModel([g('Out', '2027-02-01', 'day'), g('Now', today, 'day')], today).title).toBe('Now · Today');
    expect(trayModel([g('TBA', null, 'tba')], today)).toMatchObject({ title: '', tooltip: 'Hypeline' });
  });

  it('caps the dropdown at five', () => {
    const many = Array.from({ length: 8 }, (_, i) => g(`G${i}`, `2027-03-0${i + 1}`, 'day'));
    expect(trayModel(many, today).releases).toHaveLength(5);
  });
});
