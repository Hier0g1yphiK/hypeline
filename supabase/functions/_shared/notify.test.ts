import { describe, expect, it } from 'vitest';
import { localClock, planNotifications, sentKey, type NotifyGame, type NotifyInput } from './notify.ts';

const fable: NotifyGame = { id: 1, name: 'Fable', release_date: '2027-02-18', date_precision: 'day', platforms: ['PC', 'Xbox Series'] };
const gow: NotifyGame = { id: 2, name: 'God of War Laufey', release_date: '2027-02-20', date_precision: 'day' };
const kirby: NotifyGame = { id: 3, name: 'Kirby', release_date: '2027-02-18', date_precision: 'day' };
const vague: NotifyGame = { id: 4, name: 'Vague', release_date: '2027-02-01', date_precision: 'month' };

const input = (over: Partial<NotifyInput>): NotifyInput => ({
  localDate: '2027-02-18',
  localHour: 10,
  weekBefore: true,
  dayOf: true,
  games: [],
  alreadySent: new Set(),
  ...over,
});

describe('planNotifications', () => {
  it('nothing before 9:00 local', () => {
    expect(planNotifications(input({ games: [fable], localHour: 8 }))).toEqual([]);
  });

  it('day of release, single game', () => {
    const [n] = planNotifications(input({ games: [fable] }));
    expect(n!.payload).toEqual({ title: 'Fable is out today', body: 'Available on PC, Xbox Series.', url: '/game/1', tag: 'day_of-1' });
    expect(n!.records).toEqual([{ gameId: 1, kind: 'day_of', releaseDate: '2027-02-18' }]);
  });

  it('combines several games out the same day', () => {
    const [n] = planNotifications(input({ games: [fable, kirby] }));
    expect(n!.payload.title).toBe('2 games you track are out today');
    expect(n!.payload.body).toBe('Fable and Kirby');
    expect(n!.payload.url).toBe('/tracked');
    expect(n!.records).toHaveLength(2);
  });

  it('week before: 1–7 days out, worded by distance', () => {
    expect(planNotifications(input({ localDate: '2027-02-11', games: [fable] }))[0]!.payload.title).toBe('Fable is out in 7 days');
    expect(planNotifications(input({ localDate: '2027-02-17', games: [fable] }))[0]!.payload.title).toBe('Fable is out tomorrow');
    expect(planNotifications(input({ localDate: '2027-02-10', games: [fable] }))).toEqual([]); // 8 days
    expect(planNotifications(input({ localDate: '2027-02-15', games: [fable] }))[0]!.payload.body).toBe('Releases on Thursday on PC, Xbox Series.');
  });

  it('day-of and week-before can go out together', () => {
    const plan = planNotifications(input({ games: [fable, gow] }));
    expect(plan.map((p) => p.records[0]!.kind)).toEqual(['day_of', 'week_before']);
    expect(plan[1]!.payload.title).toBe('God of War Laufey is out in 2 days');
  });

  it('skips what was already sent, but a new date is a new reminder', () => {
    const sent = new Set([sentKey(1, 'day_of', '2027-02-18')]);
    expect(planNotifications(input({ games: [fable], alreadySent: sent }))).toEqual([]);
    const delayed = { ...fable, release_date: '2027-02-19' };
    expect(planNotifications(input({ games: [delayed], alreadySent: sent }))[0]!.records[0]).toMatchObject({ kind: 'week_before', releaseDate: '2027-02-19' });
  });

  it('respects the preferences', () => {
    expect(planNotifications(input({ games: [fable, gow], dayOf: false })).map((p) => p.records[0]!.kind)).toEqual(['week_before']);
    expect(planNotifications(input({ games: [fable, gow], weekBefore: false })).map((p) => p.records[0]!.kind)).toEqual(['day_of']);
  });

  it('never for vague dates or past releases', () => {
    expect(planNotifications(input({ localDate: '2027-02-01', games: [vague] }))).toEqual([]);
    expect(planNotifications(input({ localDate: '2027-02-19', games: [fable] }))).toEqual([]);
  });

  it('a long list is summarised', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ id: 10 + i, name: `G${i}`, release_date: '2027-02-18', date_precision: 'day' }));
    expect(planNotifications(input({ games: many }))[0]!.payload.body).toBe('G0, G1, G2 and 2 more');
  });
});

describe('localClock', () => {
  const at = new Date('2027-02-17T23:30:00Z');
  it('converts to the user zone, crossing midnight', () => {
    expect(localClock('Europe/Berlin', at)).toEqual({ date: '2027-02-18', hour: 0 });
    expect(localClock('America/New_York', at)).toEqual({ date: '2027-02-17', hour: 18 });
  });
  it('falls back to UTC for junk zones', () => {
    expect(localClock('Not/AZone', at)).toEqual({ date: '2027-02-17', hour: 23 });
  });
});
