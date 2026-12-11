/**
 * iCalendar (RFC 5545) export. Pure TS, shared by the frontend download and the
 * `ics-feed` Edge Function (subscribable URL).
 *
 * Only exact-day releases are exported: putting "Q3 2027" on 1 July would make a
 * calendar lie. Each game is an all-day event (DTSTART;VALUE=DATE, DTEND = next day).
 *
 * The UID is stable per game (`igdb-<id>@hypeline`), so when a release date moves,
 * subscribed calendars update the existing event instead of adding a duplicate.
 * (Subscribers re-read the whole feed on refresh, so no SEQUENCE bookkeeping is needed.)
 */

export interface IcsGame {
  id: number;
  name: string;
  /** YYYY-MM-DD */
  release_date: string | null;
  date_precision: string;
  summary?: string | null;
  platforms?: string[];
  developer?: string | null;
  publisher?: string | null;
  igdb_url?: string | null;
}

export interface IcsOptions {
  /** Calendar name shown in the subscribing app. */
  name?: string;
  /** Link back to the app for each event, e.g. id => `https://app/game/${id}`. */
  gameUrl?: (id: number) => string;
  /** Override "now" (tests). */
  now?: Date;
}

export const ICS_PRODID = '-//Hypeline//Release calendar//EN';

/** Escape a TEXT value (RFC 5545 §3.3.11). */
export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/**
 * Fold a content line to at most 75 octets (UTF-8), continuing with CRLF + space.
 * Never splits a multi-byte character.
 */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
      limit = 74; // continuation lines start with a space
    }
    current += ch;
    bytes += n;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

const basicDate = (iso: string) => iso.replaceAll('-', '');

function nextDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export const isExportable = (g: IcsGame) => g.date_precision === 'day' && !!g.release_date;

export function buildIcs(games: IcsGame[], opts: IcsOptions = {}): string {
  const now = stamp(opts.now ?? new Date());
  const name = opts.name ?? 'Hypeline';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${ICS_PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
    'X-WR-CALDESC:Video game release dates from Hypeline',
    // Suggest a daily refresh to subscribing clients (Apple Calendar, Outlook).
    'REFRESH-INTERVAL;VALUE=DURATION:PT12H',
    'X-PUBLISHED-TTL:PT12H',
  ];

  const sorted = games.filter(isExportable).sort((a, b) => a.release_date!.localeCompare(b.release_date!) || a.id - b.id);
  for (const g of sorted) {
    const date = g.release_date!;
    const url = opts.gameUrl?.(g.id) ?? g.igdb_url ?? null;
    const desc = [
      g.platforms?.length ? `Platforms: ${g.platforms.join(', ')}` : null,
      g.developer ? `Developer: ${g.developer}` : null,
      g.publisher && g.publisher !== g.developer ? `Publisher: ${g.publisher}` : null,
      g.summary ? `\n${g.summary}` : null,
      url ? `\n${url}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:igdb-${g.id}@hypeline`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${basicDate(date)}`,
      `DTEND;VALUE=DATE:${basicDate(nextDay(date))}`,
      `SUMMARY:${escapeText(`🎮 ${g.name}`)}`,
      ...(desc ? [`DESCRIPTION:${escapeText(desc)}`] : []),
      ...(url ? [`URL:${url}`] : []),
      'TRANSP:TRANSPARENT', // all-day release shouldn't mark you busy
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
