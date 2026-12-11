/**
 * Phase-1 tuning report: what the hype filter returns, straight from IGDB.
 * Uses the same fetch/normalise/score code as the sync, but writes no DB.
 *
 *   npm run preview:filter                 # next 6 months (default)
 *   npm run preview:filter -- --months 12
 *
 * Needs IGDB_CLIENT_ID / IGDB_CLIENT_SECRET in .env. Writes reports/preview-<date>.md
 * and prints a summary.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { formatPeriod, PRECISION_RANK } from '../supabase/functions/_shared/dates.ts';
import { HYPE_TIERS, STORAGE_FLOOR, type HypeTier } from '../supabase/functions/_shared/hype/config.ts';
import { requiredScore, tierOf } from '../supabase/functions/_shared/hype/score.ts';
import { createIgdbClient } from '../supabase/functions/_shared/igdb/client.ts';
import { fetchUpcoming, WINDOW_MONTHS, type ScoredGame } from '../supabase/functions/_shared/igdb/upcoming.ts';

const monthsArg = process.argv.indexOf('--months');
const MONTHS = monthsArg > -1 ? Number(process.argv[monthsArg + 1]) : 6;

const igdb = createIgdbClient({
  clientId: process.env.IGDB_CLIENT_ID ?? '',
  clientSecret: process.env.IGDB_CLIENT_SECRET ?? '',
});

const result = await fetchUpcoming(igdb);
const { lookups, today } = result;

const end = new Date(`${today}T00:00:00Z`);
end.setUTCMonth(end.getUTCMonth() + MONTHS);
const horizon = end.toISOString().slice(0, 10);

const elig = (g: ScoredGame) => ({
  hypeScore: g.row.hype_score,
  gameType: g.row.game_type,
  gameStatus: g.row.game_status,
  datePrecision: g.row.date_precision,
});

const SHORT: Record<string, string> = { win: 'PC', ps5: 'PS5', 'series-x-s': 'XSX', 'switch-2': 'NS2', ps4: 'PS4', xboxone: 'XB1', switch: 'NS1', mac: 'Mac', linux: 'Linux' };
const plat = (g: ScoredGame) => [...new Set(g.platformSlugs.map((s) => SHORT[s]).filter(Boolean))].join(' ') || '—';
const genres = (g: ScoredGame) => g.row.genre_ids.map((id) => lookups.genres.get(id)?.name).filter(Boolean).slice(0, 3).join(', ');
const boosts = (g: ScoredGame) =>
  [g.breakdown.multiPlatform && 'multi', g.breakdown.firstParty && '1st', g.breakdown.majorPublisher && 'pub', g.breakdown.hasVideo && 'vid', g.breakdown.indie && '−indie'].filter(Boolean).join('+') || '';
const badge: Record<HypeTier, string> = { blockbuster: '🔥 BB', notable: '⭐ N', everything: '· E' };
const esc = (s: string | null) => (s ?? '').replace(/\|/g, '/');

const inHorizon = (g: ScoredGame) => g.row.sort_date !== null && g.row.sort_date <= horizon;
const visible = result.games.filter((g) => tierOf(elig(g)) !== null);
const sorted = (xs: ScoredGame[]) =>
  [...xs].sort((a, b) =>
    (a.row.sort_date ?? '9999').localeCompare(b.row.sort_date ?? '9999') ||
    PRECISION_RANK[a.row.date_precision] - PRECISION_RANK[b.row.date_precision] ||
    (a.row.release_date ?? '').localeCompare(b.row.release_date ?? '') ||
    b.row.hype_score - a.row.hype_score);

const periodKey = (g: ScoredGame) => {
  if (!g.row.release_date) return 'TBA';
  const [y, m] = g.row.release_date.split('-');
  // Bucket by month for day/month precision; vague dates get their own labelled bucket.
  if (g.row.date_precision === 'day' || g.row.date_precision === 'month') return `${y}-${m}`;
  return formatPeriod({ precision: g.row.date_precision, releaseDate: g.row.release_date });
};

const count = (xs: ScoredGame[], t: HypeTier) => xs.filter((g) => tierOf(elig(g)) !== null && HYPE_TIERS[tierOf(elig(g))!] >= HYPE_TIERS[t]).length;

const horizonGames = visible.filter(inHorizon);
const windowDated = visible.filter((g) => g.row.sort_date !== null);
const tbaGames = visible.filter((g) => g.row.sort_date === null);
const in12 = new Date(`${today}T00:00:00Z`);
in12.setUTCMonth(in12.getUTCMonth() + 12);
const next12 = windowDated.filter((g) => g.row.sort_date! <= in12.toISOString().slice(0, 10));

// ── Markdown report ──────────────────────────────────────────────────────
const L: string[] = [];
L.push(`# Hypeline filter preview: ${today} → ${horizon} (${MONTHS} months)`, '');
L.push(`Thresholds: blockbuster ≥ ${HYPE_TIERS.blockbuster}, notable ≥ ${HYPE_TIERS.notable}, everything ≥ ${HYPE_TIERS.everything} · storage floor ${STORAGE_FLOOR}`, '');
L.push('## Counts', '');
L.push('| Tier | Next ' + MONTHS + ' months | Next 12 months | Full ' + WINDOW_MONTHS + '-month window | TBA |', '|---|---|---|---|---|');
for (const t of ['blockbuster', 'notable', 'everything'] as HypeTier[]) {
  L.push(`| ${t} | ${count(horizonGames, t)} | ${count(next12, t)} | ${count(windowDated, t)} | ${count(tbaGames, t)} |`);
}
L.push('', `IGDB candidates fetched: ${result.games.length} (stored: ${result.games.filter((g) => g.stored).length}) · IGDB requests: ${result.igdbRequests} · follows source: ${result.followsSource}`, '');

L.push(`## Releases by month (score ≥ ${HYPE_TIERS.everything})`, '');
let currentKey = '';
for (const g of sorted(horizonGames)) {
  const key = periodKey(g);
  if (key !== currentKey) {
    currentKey = key;
    L.push('', `### ${/^\d{4}-\d{2}$/.test(key) ? new Date(`${key}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : key}`, '');
    L.push('| Score | Tier | Game | Date | Platforms | Genres | Publisher | Hypes | WtP | Boosts | Type |', '|---|---|---|---|---|---|---|---|---|---|---|');
  }
  const t = tierOf(elig(g))!;
  L.push(`| ${g.row.hype_score} | ${badge[t]} | ${esc(g.row.name)} | ${formatPeriod({ precision: g.row.date_precision, releaseDate: g.row.release_date })} | ${plat(g)} | ${esc(genres(g))} | ${esc(g.row.publisher)} | ${g.row.hypes} | ${g.row.follows} | ${boosts(g)} | ${g.row.game_type} |`);
}

L.push('', '## TBA (no date)', '');
L.push('| Score | Tier | Game | Platforms | Publisher | Hypes | WtP |', '|---|---|---|---|---|---|---|');
for (const g of [...tbaGames].sort((a, b) => b.row.hype_score - a.row.hype_score)) {
  L.push(`| ${g.row.hype_score} | ${badge[tierOf(elig(g))!]} | ${esc(g.row.name)} | ${plat(g)} | ${esc(g.row.publisher)} | ${g.row.hypes} | ${g.row.follows} |`);
}

// Near misses: just below a threshold, so it's easy to see what a nudge would add.
const near = result.games
  .filter(inHorizon)
  .filter((g) => {
    const s = g.row.hype_score;
    const needN = requiredScore(elig(g), 'notable');
    return tierOf(elig(g)) !== 'blockbuster' && s < needN && s >= needN - 10;
  })
  .sort((a, b) => b.row.hype_score - a.row.hype_score);
L.push('', `## Near misses: within 10 points below notable (next ${MONTHS} months)`, '');
L.push('| Score | Needs | Game | Date | Publisher | Hypes | WtP | Type |', '|---|---|---|---|---|---|---|---|');
for (const g of near) {
  L.push(`| ${g.row.hype_score} | ${requiredScore(elig(g), 'notable')} | ${esc(g.row.name)} | ${formatPeriod({ precision: g.row.date_precision, releaseDate: g.row.release_date })} | ${esc(g.row.publisher)} | ${g.row.hypes} | ${g.row.follows} | ${g.row.game_type} |`);
}

// Sanity check of the name-resolved lookups.
const regionIds = (k: string) => [...lookups.regions].filter(([, v]) => v === k).map(([id]) => id).join(',') || 'NOT FOUND';
L.push('', '## Lookup sanity check', '');
L.push(`- game_types: ${[...lookups.gameTypes].map(([id, k]) => `${id}=${k}`).join(', ')}`);
L.push(`- game_statuses: ${[...lookups.gameStatuses].map(([id, k]) => `${id}=${k}`).join(', ')}`);
L.push(`- date_formats: ${[...lookups.dateFormats].map(([id, k]) => `${id}=${k}`).join(', ')}`);
L.push(`- regions: europe=${regionIds('europe')}, worldwide=${regionIds('worldwide')}`);
L.push(`- "Want to Play" popularity_type id: ${lookups.wantToPlayTypeId ?? 'NOT FOUND (follows = 0 for all games)'}`);
L.push(`- major platforms: ${[...lookups.platforms.values()].filter((p) => p.isMajor).map((p) => `${p.name} (#${p.id}, ${p.slug})`).join('; ') || 'NONE MATCHED'}`);

mkdirSync('reports', { recursive: true });
const file = `reports/preview-${today}.md`;
writeFileSync(file, L.join('\n') + '\n');

// ── Console summary ──────────────────────────────────────────────────────
console.log(`\nNext ${MONTHS} months: blockbuster ${count(horizonGames, 'blockbuster')} · notable ${count(horizonGames, 'notable')} · everything ${count(horizonGames, 'everything')}`);
console.log(`Next 12 months (notable): ${count(next12, 'notable')}  ·  TBA (notable+): ${tbaGames.length}`);
console.log(`IGDB requests: ${result.igdbRequests}  ·  follows source: ${result.followsSource}`);
console.log(`Report: ${file}\n`);
