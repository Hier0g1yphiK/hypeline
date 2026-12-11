import { describe, expect, it } from 'vitest';
import { buildIcs, escapeText, foldLine, type IcsGame } from './ics.ts';

const now = new Date('2026-12-11T10:00:00Z');
const game = (over: Partial<IcsGame> = {}): IcsGame => ({
  id: 92550,
  name: 'Fable',
  release_date: '2027-02-18',
  date_precision: 'day',
  platforms: ['PC', 'Xbox Series'],
  developer: 'Playground Games',
  publisher: 'Xbox Game Studios',
  ...over,
});

describe('buildIcs', () => {
  it('writes an all-day event with a stable UID and CRLF line endings', () => {
    const ics = buildIcs([game()], { now });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
    expect(ics).toContain('UID:igdb-92550@hypeline');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270218');
    expect(ics).toContain('DTEND;VALUE=DATE:20270219');
    expect(ics).toContain('DTSTAMP:20261211T100000Z');
  });

  it('exports exact days only', () => {
    const ics = buildIcs(
      [game(), game({ id: 2, date_precision: 'month' }), game({ id: 3, date_precision: 'quarter' }), game({ id: 4, release_date: null, date_precision: 'tba' })],
      { now },
    );
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it('DTEND crosses month and year boundaries', () => {
    expect(buildIcs([game({ release_date: '2027-12-31' })], { now })).toContain('DTEND;VALUE=DATE:20280101');
    expect(buildIcs([game({ release_date: '2028-02-28' })], { now })).toContain('DTEND;VALUE=DATE:20280229');
  });

  it('uses the app link when given', () => {
    const ics = buildIcs([game()], { now, gameUrl: (id) => `https://hypeline.app/game/${id}` });
    expect(ics).toContain('URL:https://hypeline.app/game/92550');
  });

  it('an empty list is still a valid calendar', () => {
    const ics = buildIcs([], { now });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).not.toContain('BEGIN:VEVENT');
  });
});

describe('escapeText', () => {
  it('escapes the RFC 5545 specials', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });
});

describe('foldLine', () => {
  const bytes = (s: string) => new TextEncoder().encode(s).length;

  it('leaves short lines alone', () => {
    expect(foldLine('SUMMARY:Fable')).toBe('SUMMARY:Fable');
  });

  it('keeps every physical line within 75 octets and unfolds back to the original', () => {
    const line = `DESCRIPTION:${'Ünïcødé 🎮 '.repeat(30)}`;
    const folded = foldLine(line);
    for (const part of folded.split('\r\n')) expect(bytes(part)).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });
});
