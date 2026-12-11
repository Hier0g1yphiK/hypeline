/**
 * Timeline logic, kept pure so it can be tested.
 *
 * filterGames: tier (shared isVisible) + genre/platform filters + pin/hide.
 * buildTimeline: groups into ordered sections. Vague dates get their own labelled
 *   bucket at the END of their period, never a faked day:
 *     … March 2027 · Q1 2027 · April 2027 … December 2027 · Q4 2027 · 2027 · … · TBA
 */
import type { HypeTier } from '@shared/hype/config.ts';
import { isVisible } from '@shared/hype/score.ts';
import type { Game, Overrides } from '@/data/types.ts';

export interface TimelineFilters {
  tier: HypeTier;
  /** null = all genres. A game matches if it has ANY selected genre. */
  genreIds: ReadonlySet<number> | null;
  /** null = all platforms. A game matches if it's on ANY selected platform. */
  platformIds: ReadonlySet<number> | null;
  overrides: Overrides;
  /** YYYY-MM-DD; anything whose period has fully passed is dropped. */
  today: string;
}

const intersects = (ids: readonly number[], set: ReadonlySet<number> | null) =>
  set === null || set.size === 0 || ids.length === 0 || ids.some((id) => set.has(id));

export function filterGames(games: readonly Game[], f: TimelineFilters): Game[] {
  return games.filter((g) => {
    if (g.sort_date !== null && g.sort_date < f.today) return false;
    const override = f.overrides.get(g.id);
    if (override === 'hide') return false;
    if (override === 'pin') return true; // pinned games bypass every filter
    const eligible = isVisible(
      { hypeScore: g.hype_score, gameType: g.game_type, gameStatus: g.game_status, datePrecision: g.date_precision },
      f.tier,
    );
    return eligible && intersects(g.genre_ids, f.genreIds) && intersects(g.platform_ids, f.platformIds);
  });
}

export type SectionKind = 'month' | 'quarter' | 'year' | 'tba';

export interface TimelineSection {
  key: string;
  kind: SectionKind;
  /** "March 2027", "Q1 2027", "2027", "TBA" */
  label: string;
  /** Year the section belongs to (for year dividers); null for TBA. */
  year: number | null;
  games: Game[];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KIND_RANK: Record<SectionKind, number> = { month: 0, quarter: 1, year: 2, tba: 3 };

function sectionOf(g: Game): { key: string; kind: SectionKind; label: string; year: number | null; end: string } {
  if (!g.release_date || !g.sort_date || g.date_precision === 'tba') {
    return { key: 'tba', kind: 'tba', label: 'TBA', year: null, end: '9999-12-31' };
  }
  const y = Number(g.release_date.slice(0, 4));
  const m = Number(g.release_date.slice(5, 7));
  switch (g.date_precision) {
    case 'day':
    case 'month': {
      const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      return { key: `m-${y}-${m}`, kind: 'month', label: `${MONTHS[m - 1]} ${y}`, year: y, end };
    }
    case 'quarter': {
      const q = Math.floor((m - 1) / 3) + 1;
      return { key: `q-${y}-${q}`, kind: 'quarter', label: `Q${q} ${y}`, year: y, end: g.sort_date };
    }
    case 'year':
      return { key: `y-${y}`, kind: 'year', label: `${y}`, year: y, end: g.sort_date };
  }
}

/** Exact days first (by date), then month-only dates, then by hype. */
function compareWithinSection(a: Game, b: Game): number {
  const aDay = a.date_precision === 'day' ? 0 : 1;
  const bDay = b.date_precision === 'day' ? 0 : 1;
  if (aDay !== bDay) return aDay - bDay;
  if (aDay === 0 && a.release_date !== b.release_date) return (a.release_date ?? '').localeCompare(b.release_date ?? '');
  return b.hype_score - a.hype_score || a.name.localeCompare(b.name);
}

export function buildTimeline(games: readonly Game[]): TimelineSection[] {
  const sections = new Map<string, TimelineSection & { end: string }>();
  for (const g of games) {
    const s = sectionOf(g);
    const existing = sections.get(s.key);
    if (existing) existing.games.push(g);
    else sections.set(s.key, { ...s, games: [g] });
  }
  return [...sections.values()]
    .sort((a, b) => a.end.localeCompare(b.end) || KIND_RANK[a.kind] - KIND_RANK[b.kind])
    .map(({ end: _end, ...s }) => ({ ...s, games: s.games.sort(compareWithinSection) }));
}

/** Local date as YYYY-MM-DD (release dates are calendar dates, not instants). */
export function localToday(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
