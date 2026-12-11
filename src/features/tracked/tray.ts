/**
 * What the macOS menu bar item shows: a title like "GTA VI · 12d" for the next tracked
 * release, plus up to five upcoming releases for the dropdown. Pure, so it's tested.
 */
import type { Game } from '@/data/types.ts';
import { cardDate, countdown } from '@/lib/format.ts';
import { sortTracked } from './sortTracked.ts';

export interface TrayModel {
  /** Text beside the menu bar icon; empty = icon only. */
  title: string;
  tooltip: string;
  releases: { id: number; label: string }[];
}

export const TRAY_TITLE_MAX = 18;
export const TRAY_ITEMS = 5;

/** Shorten long names for the menu bar: drop subtitles, then truncate. */
export function trayName(name: string, max = TRAY_TITLE_MAX): string {
  let n = name.trim();
  if (n.length > max) n = n.split(/\s*[:–—-]\s+/)[0]!; // "Intergalactic: The Heretic Prophet" → "Intergalactic"
  if (n.length > max) n = `${n.slice(0, max - 1).trimEnd()}…`;
  return n;
}

export function trayModel(tracked: Game[], today: string): TrayModel {
  const { upcoming } = sortTracked(tracked, today);
  const dated = upcoming.filter((g) => countdown(g, today));
  const next = dated.find((g) => g.date_precision === 'day') ?? dated[0];
  const cd = next ? countdown(next, today) : null;

  const releases = upcoming.slice(0, TRAY_ITEMS).map((g) => {
    const c = countdown(g, today);
    return { id: g.id, label: `${g.name}: ${cardDate(g)}${c ? ` (${c.short})` : ''}` };
  });

  return {
    title: next && cd ? `${trayName(next.name)} · ${cd.short}` : '',
    tooltip: next && cd ? `Next up: ${next.name}, ${cardDate(next)}` : 'Hypeline',
    releases,
  };
}
