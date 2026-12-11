import { describe, expect, it } from 'vitest';
import { BOOSTS, HYPE_TIERS, PENALTIES, SCALE, STORAGE_FLOOR, TBA_MIN_TIER } from './config.ts';
import {
  computeHypeScore,
  countMajorPlatforms,
  isFirstPartyPublisher,
  isMajorPublisher,
  isVisible,
  requiredScore,
  shouldStore,
  tierOf,
  type EligibilityInput,
  type ScoreInput,
} from './score.ts';

const base: ScoreInput = { hypes: 0, follows: 0, platformSlugs: [], publisher: null, videoCount: 0 };
const score = (over: Partial<ScoreInput>) => computeHypeScore({ ...base, ...over }).score;

const game = (over: Partial<EligibilityInput>): EligibilityInput => ({
  hypeScore: 100,
  gameType: 'main_game',
  gameStatus: null,
  datePrecision: 'day',
  ...over,
});

describe('computeHypeScore', () => {
  it('is 0 for a game nobody follows with no boosts', () => {
    expect(score({})).toBe(0);
  });

  it('increases monotonically with hypes and follows', () => {
    expect(score({ hypes: 100 })).toBeGreaterThan(score({ hypes: 10 }));
    expect(score({ follows: 100 })).toBeGreaterThan(score({ follows: 10 }));
  });

  it('is log-scaled: 10× the hypes adds a constant, not 10×', () => {
    const a = score({ hypes: 99 });
    const b = score({ hypes: 999 });
    const c = score({ hypes: 9999 });
    expect(b - a).toBeCloseTo(c - b, 0);
    expect(c).toBeLessThan(a * 3);
  });

  it('weights hypes more than follows', () => {
    expect(score({ hypes: 500 })).toBeGreaterThan(score({ follows: 500 }));
  });

  it('applies each boost exactly once', () => {
    expect(score({ platformSlugs: ['win', 'ps5'] })).toBeCloseTo(SCALE * BOOSTS.multiPlatform);
    expect(score({ publisher: 'Capcom' })).toBeCloseTo(SCALE * BOOSTS.majorPublisher);
    expect(score({ videoCount: 3 })).toBeCloseTo(SCALE * BOOSTS.hasVideo);
  });

  it('first-party publishers get the bigger boost instead of (not on top of) the major one', () => {
    const r = computeHypeScore({ ...base, publisher: 'Nintendo' });
    expect(r.firstParty).toBe(true);
    expect(r.majorPublisher).toBe(false);
    expect(r.score).toBeCloseTo(SCALE * BOOSTS.firstPartyPublisher);
    expect(BOOSTS.firstPartyPublisher).toBeGreaterThan(BOOSTS.majorPublisher);
  });

  it('a co-published first-party game counts as first-party', () => {
    expect(computeHypeScore({ ...base, publisher: 'FromSoftware, Nintendo' }).firstParty).toBe(true);
  });

  it('indie genre applies a penalty, floored at 0', () => {
    const plain = score({ hypes: 50, follows: 100 });
    const indie = score({ hypes: 50, follows: 100, genreSlugs: ['adventure', 'indie'] });
    expect(plain - indie).toBeCloseTo(SCALE * PENALTIES.indie, 0);
    expect(score({ genreSlugs: ['indie'] })).toBe(0);
  });

  it('a low-follow first-party game outranks an equally followed indie by a wide margin', () => {
    const kirbyLike = score({ hypes: 17, follows: 18, platformSlugs: ['switch-2'], publisher: 'Nintendo', videoCount: 1 });
    const indieLike = score({ hypes: 17, follows: 18, platformSlugs: ['win'], publisher: 'Tiny Indie Co', videoCount: 1, genreSlugs: ['indie'] });
    expect(kirbyLike).toBeGreaterThanOrEqual(HYPE_TIERS.notable);
    expect(indieLike).toBeLessThan(HYPE_TIERS.everything);
  });

  it('boosts alone cannot reach any visibility tier', () => {
    const max = score({ platformSlugs: ['win', 'ps5', 'series-x-s', 'switch-2'], publisher: 'Nintendo', videoCount: 9 });
    expect(max).toBeLessThan(HYPE_TIERS.everything);
  });

  it('a heavily anticipated AAA game reaches blockbuster', () => {
    const s = score({ hypes: 2000, follows: 8000, platformSlugs: ['ps5', 'series-x-s'], publisher: 'Rockstar Games', videoCount: 2 });
    expect(s).toBeGreaterThanOrEqual(HYPE_TIERS.blockbuster);
  });

  it('a small indie stays below notable', () => {
    expect(score({ hypes: 15, follows: 60, platformSlugs: ['win'] })).toBeLessThan(HYPE_TIERS.notable);
  });

  it('treats negative / NaN counts as zero', () => {
    expect(score({ hypes: -5, follows: Number.NaN })).toBe(0);
  });

  it('returns a one-decimal score and a breakdown', () => {
    const r = computeHypeScore({ ...base, hypes: 123, follows: 456, videoCount: 1 });
    expect(Number.isInteger(r.score * 10)).toBe(true);
    expect(r.hasVideo).toBe(true);
    expect(r.multiPlatform).toBe(false);
  });
});

describe('isMajorPublisher', () => {
  it.each([
    'Sony Interactive Entertainment', 'Take-Two Interactive', '2K', '2K Games', 'Sega of America',
    'Warner Bros. Games', 'Bandai Namco Entertainment', 'Level-5', 'Xbox Game Studios', 'Nintendo',
  ])('matches %s', (p) => expect(isMajorPublisher(p)).toBe(true));

  it.each(['Epicurean Games', '2Kool Studio', 'Tiny Indie Co', ''])('does not match %s', (p) =>
    expect(isMajorPublisher(p)).toBe(false));

  it('handles null', () => expect(isMajorPublisher(null)).toBe(false));
});

describe('isFirstPartyPublisher', () => {
  it.each(['Nintendo', 'The Pokémon Company', 'Sony Interactive Entertainment', 'Xbox Game Studios', 'Microsoft Studios'])(
    'matches %s', (p) => expect(isFirstPartyPublisher(p)).toBe(true));
  it.each(['Capcom', 'Bethesda Softworks', 'Sega'])('does not match %s', (p) => expect(isFirstPartyPublisher(p)).toBe(false));
});

describe('countMajorPlatforms', () => {
  it('counts distinct major platforms only', () => {
    expect(countMajorPlatforms(['win', 'win', 'mac', 'ps5', 'linux'])).toBe(2);
  });
});

describe('visibility rules', () => {
  it('excludes DLC / bundles regardless of score, even when pinned at store time', () => {
    expect(shouldStore(game({ gameType: 'dlc_addon', hypeScore: 999 }))).toBe(false);
    expect(shouldStore(game({ gameType: 'bundle', hypeScore: 999 }))).toBe(false);
    expect(isVisible(game({ gameType: 'expansion', hypeScore: 999 }), 'everything')).toBe(false);
  });

  it('keeps standalone expansions and remakes as normal games', () => {
    expect(isVisible(game({ gameType: 'standalone_expansion', hypeScore: HYPE_TIERS.notable }), 'notable')).toBe(true);
    expect(isVisible(game({ gameType: 'remake', hypeScore: HYPE_TIERS.notable }), 'notable')).toBe(true);
  });

  it('requires blockbuster for remasters and ports on every tier', () => {
    const remaster = game({ gameType: 'remaster', hypeScore: HYPE_TIERS.blockbuster - 1 });
    expect(isVisible(remaster, 'everything')).toBe(false);
    expect(shouldStore(remaster)).toBe(false);
    expect(isVisible({ ...remaster, hypeScore: HYPE_TIERS.blockbuster }, 'everything')).toBe(true);
    expect(requiredScore({ gameType: 'port', gameStatus: null, datePrecision: 'day' }, 'notable')).toBe(HYPE_TIERS.blockbuster);
  });

  it('requires TBA_MIN_TIER for TBA games', () => {
    const tba = game({ datePrecision: 'tba', hypeScore: HYPE_TIERS[TBA_MIN_TIER] - 1 });
    expect(isVisible(tba, 'everything')).toBe(false);
    expect(isVisible({ ...tba, hypeScore: HYPE_TIERS[TBA_MIN_TIER] }, 'everything')).toBe(true);
  });

  it('drops cancelled and rumoured games', () => {
    expect(shouldStore(game({ gameStatus: 'cancelled', hypeScore: 999 }))).toBe(false);
    expect(shouldStore(game({ gameStatus: 'rumored', hypeScore: 999 }))).toBe(false);
  });

  it('does not store anything below the storage floor', () => {
    expect(shouldStore(game({ hypeScore: STORAGE_FLOOR - 0.1 }))).toBe(false);
  });

  it('tiers are nested: blockbuster ⊂ notable ⊂ everything', () => {
    for (const s of [40, 52, 62, 80, 150]) {
      const g = game({ hypeScore: s });
      if (isVisible(g, 'blockbuster')) expect(isVisible(g, 'notable')).toBe(true);
      if (isVisible(g, 'notable')) expect(isVisible(g, 'everything')).toBe(true);
    }
  });

  it('pin always shows and hide always hides', () => {
    expect(isVisible(game({ hypeScore: 0 }), 'blockbuster', 'pin')).toBe(true);
    expect(isVisible(game({ hypeScore: 999 }), 'everything', 'hide')).toBe(false);
  });

  it('tierOf reports the highest tier reached', () => {
    expect(tierOf(game({ hypeScore: HYPE_TIERS.blockbuster }))).toBe('blockbuster');
    expect(tierOf(game({ hypeScore: HYPE_TIERS.notable }))).toBe('notable');
    expect(tierOf(game({ hypeScore: HYPE_TIERS.everything - 1 }))).toBeNull();
  });
});
