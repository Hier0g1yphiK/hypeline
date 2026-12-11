/**
 * ╔══════════════════════════════════════════════════════════════════════╗
 * ║  HYPE TUNING KNOBS. Change numbers here; score.ts holds the logic.   ║
 * ╚══════════════════════════════════════════════════════════════════════╝
 *
 * This file is pure TypeScript with no runtime-specific imports, so the Deno Edge
 * Functions, the Node scripts and the React frontend (via the `@shared` alias)
 * all use the same values.
 *
 * After changing anything here:
 *   1. `npm test` (the tests check the scoring properties, not exact numbers)
 *   2. `npm run preview:filter` to see what each tier now returns
 *   3. redeploy `sync-games` so stored `hype_score`s are recomputed on the next sync
 */

/**
 * Interest weights. Each signal is log-scaled (ln(1 + n)), so doubling the followers
 * adds a fixed amount instead of doubling the score. Otherwise one mega-release
 * would flatten everything else.
 */
export const WEIGHTS = {
  /** IGDB `hypes`: follows collected before release. The main signal. */
  hypes: 1.0,
  /** IGDB PopScore "Want to Play" (stands in for the deprecated `follows`). Overlaps with hypes, so it weighs less. */
  follows: 0.6,
} as const;

/**
 * Additive boosts, in the same log units as the interest terms. Adding in log space
 * multiplies the effective interest: +0.5 ≈ ×1.65, +0.6 ≈ ×1.8, +0.3 ≈ ×1.35.
 * Boosts alone (max 2.2 → 22 points) can never lift an unknown game over a threshold.
 */
export const BOOSTS = {
  /** Released on at least `multiPlatformMin` of MAJOR_PLATFORM_SLUGS. */
  multiPlatform: 0.5,
  multiPlatformMin: 2,
  /** Publisher matches MAJOR_PUBLISHERS. */
  majorPublisher: 0.6,
  /**
   * Publisher is a platform holder (FIRST_PARTY_PUBLISHERS). Replaces majorPublisher
   * rather than adding to it. IGDB's audience under-follows these (Kirby has 17 hypes,
   * Pokémon 16), so they get a bigger lift: +1.4 ≈ ×4 effective interest.
   */
  firstPartyPublisher: 1.4,
  /** Has at least one trailer/video on IGDB. */
  hasVideo: 0.3,
} as const;

/**
 * Penalties, in the same log units, subtracted from the score.
 * indie: IGDB "Indie" genre. −0.8 ≈ ×0.45, so a small indie needs about twice the
 * following to reach a tier. Breakout indies (Witchbrook 82 → 74) still get through.
 */
export const PENALTIES = {
  indie: 0.8,
} as const;

/** IGDB genre slugs that trigger PENALTIES.indie. */
export const INDIE_GENRE_SLUGS: ReadonlySet<string> = new Set(['indie']);

/** Final score = SCALE × (interest + boosts), rounded to one decimal place. */
export const SCALE = 10;

/**
 * Visibility tiers: the "Hype filter" slider in settings. A game shows when
 * hype_score ≥ the threshold of the selected tier.
 *
 * Calibrated 2026-12-11 against live IGDB data (scripts/preview-filter.ts):
 *   blockbuster 80 → ~26 dated releases/year
 *   notable     62 → ~85/year   (default; target was 50–150)
 *   everything  52 → ~150/year
 * IGDB hype counts are small (the top upcoming game has ~450), so scores sit lower
 * than you might expect: the best-hyped upcoming game scores ~115.
 */
export const HYPE_TIERS = {
  blockbuster: 80,
  notable: 62,
  everything: 52,
} as const;

export type HypeTier = keyof typeof HYPE_TIERS;

/** The single default threshold. Change this to move the default for everyone. */
export const DEFAULT_TIER: HypeTier = 'notable';

/** The sync doesn't store games below this score at all. Keep it ≤ HYPE_TIERS.everything. */
export const STORAGE_FLOOR = 45;

/**
 * Games with no date at all (TBA) need at least this tier to show. Blockbuster keeps it
 * to ~13 games (TES VI, Deadlock, …); "notable" let in ~70, mostly long-stalled projects.
 */
export const TBA_MIN_TIER: HypeTier = 'blockbuster';

/** IGDB theme slugs that are never shown (adult-only titles otherwise score surprisingly well). */
export const EXCLUDED_THEME_SLUGS: ReadonlySet<string> = new Set(['erotic']);

/**
 * IGDB game_type keys (the endpoint's `type` names, normalised to snake_case).
 * Main games, standalone expansions and remakes are scored normally.
 */
export const EXCLUDED_GAME_TYPES: ReadonlySet<string> = new Set([
  'dlc', 'dlc_addon', 'expansion', 'bundle', 'mod', 'episode', 'season', 'pack', 'update', 'fork',
]);

/** Re-releases of old games: only shown when they reach the blockbuster tier anyway. */
export const BLOCKBUSTER_ONLY_GAME_TYPES: ReadonlySet<string> = new Set([
  'remaster', 'port', 'expanded_game',
]);

/** IGDB game_status keys that drop a game entirely. */
export const EXCLUDED_GAME_STATUSES: ReadonlySet<string> = new Set([
  'cancelled', 'rumored', 'delisted', 'offline',
]);

/**
 * "Major" platforms, used for the multi-platform boost and onboarding choices.
 * Matched on IGDB platform slug; the preview report lists what got resolved.
 */
export const MAJOR_PLATFORM_SLUGS: ReadonlySet<string> = new Set([
  'win',          // PC (Microsoft Windows)
  'ps5',          // PlayStation 5
  'series-x-s',   // Xbox Series X|S
  'switch-2',     // Nintendo Switch 2
]);

/**
 * Well-known publishers. Matching is a case-insensitive substring test on the
 * normalised publisher name, so "Sega of America" matches "sega".
 * Keep patterns specific: "epic games", not "epic".
 */
export const MAJOR_PUBLISHERS: readonly string[] = [
  'bethesda', 'activision', 'blizzard', 'electronic arts', 'ubisoft',
  'take two', 'rockstar games', '2k', 'square enix', 'capcom', 'bandai namco',
  'sega', 'konami', 'warner bros', 'cd projekt', 'fromsoftware', 'koei tecmo',
  'plaion', 'deep silver', 'thq nordic', 'focus entertainment', 'krafton',
  'netease', 'tencent', 'hoyoverse', 'mihoyo', 'nexon', 'ncsoft', 'epic games',
  'valve', 'riot games', 'paradox interactive', 'annapurna interactive',
  'devolver digital', 'private division', 'level 5',
];

/**
 * Platform holders' own publishing labels (same matching rules as MAJOR_PUBLISHERS).
 * These get BOOSTS.firstPartyPublisher instead of BOOSTS.majorPublisher.
 */
export const FIRST_PARTY_PUBLISHERS: readonly string[] = [
  'nintendo', 'pokemon company', 'sony interactive', 'playstation publishing',
  'xbox game studios', 'microsoft',
];
