/**
 * Hype scoring and visibility rules for Hypeline.
 *
 *   interest   = WEIGHTS.hypes · ln(1 + hypes) + WEIGHTS.follows · ln(1 + follows)
 *   boost      = multiPlatform? + (firstParty? | majorPublisher?) + hasVideo?   (see config.ts)
 *   penalty    = indie?
 *   hype_score = SCALE · (interest + boost − penalty), rounded to 0.1, floored at 0
 *
 * Then:
 *   shouldStore()  decides at sync time whether the game goes in the DB at all.
 *   isVisible()    decides per user (tier slider + pin/hide) whether it shows.
 *
 * All the numbers live in ./config.ts. This file only holds the logic.
 */
import {
  BLOCKBUSTER_ONLY_GAME_TYPES,
  BOOSTS,
  EXCLUDED_GAME_STATUSES,
  EXCLUDED_GAME_TYPES,
  FIRST_PARTY_PUBLISHERS,
  HYPE_TIERS,
  INDIE_GENRE_SLUGS,
  MAJOR_PLATFORM_SLUGS,
  MAJOR_PUBLISHERS,
  PENALTIES,
  SCALE,
  STORAGE_FLOOR,
  TBA_MIN_TIER,
  WEIGHTS,
  type HypeTier,
} from './config.ts';

export interface ScoreInput {
  hypes: number;
  follows: number;
  /** IGDB platform slugs the game is announced for. */
  platformSlugs: readonly string[];
  /** IGDB genre slugs (used for the indie penalty). */
  genreSlugs?: readonly string[];
  publisher: string | null;
  videoCount: number;
}

export interface ScoreBreakdown {
  score: number;
  hypesPart: number;
  followsPart: number;
  multiPlatform: boolean;
  majorPublisher: boolean;
  firstParty: boolean;
  hasVideo: boolean;
  indie: boolean;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const logCount = (n: number) => Math.log1p(Math.max(0, Number.isFinite(n) ? n : 0));

/** Lowercase, accents stripped, punctuation → spaces. "Take-Two Interactive" → "take two interactive", "Pokémon" → "pokemon". */
export function normalizeName(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function matchesAny(publisher: string | null, patterns: readonly string[]): boolean {
  if (!publisher) return false;
  const n = ` ${normalizeName(publisher)} `;
  // Pad with spaces so short patterns like "2k" only match whole words.
  return patterns.some((p) => n.includes(` ${p} `));
}

export const isFirstPartyPublisher = (publisher: string | null) => matchesAny(publisher, FIRST_PARTY_PUBLISHERS);

/** Any well-known publisher, platform holders included. */
export const isMajorPublisher = (publisher: string | null) =>
  matchesAny(publisher, MAJOR_PUBLISHERS) || isFirstPartyPublisher(publisher);

export function countMajorPlatforms(platformSlugs: readonly string[]): number {
  return new Set(platformSlugs.filter((s) => MAJOR_PLATFORM_SLUGS.has(s))).size;
}

export function computeHypeScore(input: ScoreInput): ScoreBreakdown {
  const hypesPart = WEIGHTS.hypes * logCount(input.hypes);
  const followsPart = WEIGHTS.follows * logCount(input.follows);

  const multiPlatform = countMajorPlatforms(input.platformSlugs) >= BOOSTS.multiPlatformMin;
  const firstParty = isFirstPartyPublisher(input.publisher);
  const majorPublisher = !firstParty && isMajorPublisher(input.publisher);
  const hasVideo = input.videoCount > 0;
  const indie = (input.genreSlugs ?? []).some((g) => INDIE_GENRE_SLUGS.has(g));

  const boost =
    (multiPlatform ? BOOSTS.multiPlatform : 0) +
    (firstParty ? BOOSTS.firstPartyPublisher : majorPublisher ? BOOSTS.majorPublisher : 0) +
    (hasVideo ? BOOSTS.hasVideo : 0);
  const penalty = indie ? PENALTIES.indie : 0;

  return {
    score: Math.max(0, round1(SCALE * (hypesPart + followsPart + boost - penalty))),
    hypesPart: round1(hypesPart),
    followsPart: round1(followsPart),
    multiPlatform,
    majorPublisher,
    firstParty,
    hasVideo,
    indie,
  };
}

// ───────────────────────────── Eligibility ─────────────────────────────

export type DatePrecision = 'day' | 'month' | 'quarter' | 'year' | 'tba';

export interface EligibilityInput {
  hypeScore: number;
  /** Normalised IGDB game_type key, e.g. "main_game", "remaster". */
  gameType: string;
  /** Normalised IGDB game_status key, or null. */
  gameStatus: string | null;
  datePrecision: DatePrecision;
}

export type Override = 'pin' | 'hide' | null | undefined;

/** The minimum score this game needs to reach the given tier, after per-type rules. */
export function requiredScore(game: Omit<EligibilityInput, 'hypeScore'>, tier: HypeTier): number {
  let required: number = HYPE_TIERS[tier];
  if (BLOCKBUSTER_ONLY_GAME_TYPES.has(game.gameType)) required = Math.max(required, HYPE_TIERS.blockbuster);
  if (game.datePrecision === 'tba') required = Math.max(required, HYPE_TIERS[TBA_MIN_TIER]);
  return required;
}

/** Excluded outright: DLC/bundles/etc. or cancelled/rumoured. Overrides can't bring these back. */
export function isExcludedKind(game: Pick<EligibilityInput, 'gameType' | 'gameStatus'>): boolean {
  return (
    EXCLUDED_GAME_TYPES.has(game.gameType) ||
    (game.gameStatus !== null && EXCLUDED_GAME_STATUSES.has(game.gameStatus))
  );
}

/**
 * Sync-time gate: is this game worth storing? Stores everything that could show on
 * the loosest tier, so the slider never needs a re-sync.
 */
export function shouldStore(game: EligibilityInput): boolean {
  if (isExcludedKind(game)) return false;
  if (game.hypeScore < STORAGE_FLOOR) return false;
  return game.hypeScore >= requiredScore(game, 'everything');
}

/** Per-user gate: tier slider plus manual pin/hide. */
export function isVisible(game: EligibilityInput, tier: HypeTier, override?: Override): boolean {
  if (override === 'hide') return false;
  if (override === 'pin') return true;
  if (isExcludedKind(game)) return false;
  return game.hypeScore >= requiredScore(game, tier);
}

/** The highest tier a game reaches (for badges and the preview report), or null. */
export function tierOf(game: EligibilityInput): HypeTier | null {
  const order: HypeTier[] = ['blockbuster', 'notable', 'everything'];
  return order.find((t) => isVisible(game, t)) ?? null;
}
