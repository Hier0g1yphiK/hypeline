import type { HypeTier } from '@shared/hype/config.ts';
import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Chip } from '@/components/Chip.tsx';
import { useCatalogue, useGames, useOverrides, useProfile, useSetTracked, useTracked } from '@/data/hooks.ts';
import type { Game, NamedRef, Profile, Tracked } from '@/data/types.ts';
import { GameCard, genreLabel, type CardLookups } from './GameCard.tsx';
import { buildTimeline, filterGames, localToday, type TimelineSection } from './timeline.ts';

const TIER_LABEL: Record<HypeTier, string> = {
  blockbuster: 'Blockbusters only',
  notable: 'Notable',
  everything: 'Everything-ish',
};

type GenreMode = { kind: 'mine' } | { kind: 'all' } | { kind: 'custom'; ids: Set<number> };

export function TimelinePage({ userId }: { userId: string }) {
  const games = useGames();
  const catalogue = useCatalogue();
  const profile = useProfile(userId);
  const overrides = useOverrides(userId);
  const tracked = useTracked(userId);
  const setTracked = useSetTracked(userId);

  if (games.error || catalogue.error) {
    return <StateMessage title="Couldn't load releases" body={(games.error ?? catalogue.error)?.message} />;
  }
  if (!games.data || !catalogue.data || !profile.data || !overrides.data || !tracked.data) return <TimelineSkeleton />;

  return (
    <Timeline
      games={games.data}
      genres={catalogue.data.genres}
      lookups={{
        genres: new Map(catalogue.data.genres.map((g) => [g.id, g])),
        platforms: new Map(catalogue.data.platforms.map((p) => [p.id, p])),
      }}
      profile={profile.data}
      overrides={overrides.data}
      tracked={tracked.data}
      onToggleTrack={(gameId, t) => setTracked.mutate({ gameId, tracked: t })}
    />
  );
}

function Timeline({
  games,
  genres,
  lookups,
  profile,
  overrides,
  tracked,
  onToggleTrack,
}: {
  games: Game[];
  genres: NamedRef[];
  lookups: CardLookups;
  profile: Profile;
  overrides: Map<number, 'pin' | 'hide'>;
  tracked: Tracked;
  onToggleTrack: (gameId: number, tracked: boolean) => void;
}) {
  const today = localToday();
  const hasFavorites = profile.favorite_genre_ids.length > 0;
  const [mode, setMode] = useState<GenreMode>(hasFavorites ? { kind: 'mine' } : { kind: 'all' });

  const genreIds = useMemo<Set<number> | null>(
    () => (mode.kind === 'all' ? null : mode.kind === 'mine' ? new Set(profile.favorite_genre_ids) : mode.ids),
    [mode, profile.favorite_genre_ids],
  );
  const platformIds = useMemo(
    () => (profile.platform_ids.length ? new Set(profile.platform_ids) : null),
    [profile.platform_ids],
  );

  // Everything that passes tier + platform (but not genre), to size the genre chips.
  const tierPool = useMemo(
    () => filterGames(games, { tier: profile.hype_tier, genreIds: null, platformIds, overrides, today }),
    [games, profile.hype_tier, platformIds, overrides, today],
  );

  const visible = useMemo(
    () => filterGames(tierPool, { tier: profile.hype_tier, genreIds, platformIds: null, overrides, today }),
    [tierPool, profile.hype_tier, genreIds, overrides, today],
  );
  const sections = useMemo(() => buildTimeline(visible), [visible]);

  const genreCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const g of tierPool) for (const id of g.genre_ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  }, [tierPool]);

  const genreChips = genres
    .filter((g) => genreCounts.has(g.id) || profile.favorite_genre_ids.includes(g.id))
    .sort((a, b) => (genreCounts.get(b.id) ?? 0) - (genreCounts.get(a.id) ?? 0));

  const toggleGenre = (id: number) => {
    const current = new Set(genreIds ?? []);
    if (genreIds === null) current.clear();
    if (current.has(id)) current.delete(id);
    else current.add(id);
    setMode(current.size === 0 ? { kind: 'all' } : { kind: 'custom', ids: current });
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-10 sm:px-6">
      {/* Filter bar */}
      <div className="sticky top-[calc(var(--header-h)+var(--titlebar-inset))] z-20 -mx-4 border-b border-line bg-void/80 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm text-ink-muted">
            <span className="font-semibold tabular-nums text-ink">{visible.length}</span> upcoming ·{' '}
            <Link to="/settings" className="text-accent-soft underline-offset-2 hover:underline">
              {TIER_LABEL[profile.hype_tier]}
            </Link>
          </p>
        </div>
        <div className="no-scrollbar -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6" role="group" aria-label="Filter by genre">
          {hasFavorites && (
            <Chip selected={mode.kind === 'mine'} onClick={() => setMode({ kind: 'mine' })}>My genres</Chip>
          )}
          <Chip selected={mode.kind === 'all'} onClick={() => setMode({ kind: 'all' })}>All</Chip>
          <span className="w-px shrink-0 self-stretch bg-line" aria-hidden />
          {genreChips.map((g) => (
            <Chip
              key={g.id}
              selected={mode.kind !== 'all' && !!genreIds?.has(g.id)}
              count={genreCounts.get(g.id) ?? 0}
              onClick={() => toggleGenre(g.id)}
            >
              {genreLabel(g)}
            </Chip>
          ))}
        </div>
      </div>

      {sections.length === 0 ? (
        <StateMessage
          title="Nothing matches"
          body="Try more genres, or loosen the hype filter in settings."
        />
      ) : (
        <TimelineSections
          sections={sections}
          lookups={lookups}
          today={today}
          overrides={overrides}
          tracked={tracked}
          onToggleTrack={onToggleTrack}
        />
      )}
    </div>
  );
}

function TimelineSections({
  sections,
  lookups,
  today,
  overrides,
  tracked,
  onToggleTrack,
}: {
  sections: TimelineSection[];
  lookups: CardLookups;
  today: string;
  overrides: Map<number, 'pin' | 'hide'>;
  tracked: Tracked;
  onToggleTrack: (gameId: number, tracked: boolean) => void;
}) {
  const thisYear = Number(today.slice(0, 4));
  return (
    <div className="mt-2">
      {sections.map((s, i) => {
        const prevYear = i > 0 ? sections[i - 1]!.year : thisYear;
        const showYear = s.year !== null && s.year !== prevYear;
        return (
          <Fragment key={s.key}>
            {showYear && (
              <div className="mt-12 flex items-center gap-4" aria-hidden>
                <span className="font-display text-5xl font-bold tracking-tighter text-transparent [-webkit-text-stroke:1px_rgb(185_166_255/0.45)] sm:text-6xl">
                  {s.year}
                </span>
                <span className="h-px flex-1 bg-gradient-to-r from-accent/40 to-transparent" />
              </div>
            )}
            <section aria-labelledby={`sec-${s.key}`} className="mt-8">
              <SectionHeader section={s} />
              <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {s.games.map((g) => (
                  <GameCard
                    key={g.id}
                    game={g}
                    lookups={lookups}
                    today={today}
                    override={overrides.get(g.id)}
                    tracked={tracked.has(g.id)}
                    onToggleTrack={onToggleTrack}
                  />
                ))}
              </div>
            </section>
          </Fragment>
        );
      })}
    </div>
  );
}

const VAGUE_NOTE: Record<TimelineSection['kind'], string | null> = {
  month: null,
  quarter: 'Exact date not announced',
  year: 'Only the year is announced',
  tba: 'No release date yet',
};

function SectionHeader({ section }: { section: TimelineSection }) {
  const vague = section.kind !== 'month';
  return (
    <header className="flex items-baseline gap-3">
      <h2
        id={`sec-${section.key}`}
        className={`font-display text-xl font-semibold tracking-tight sm:text-2xl ${vague ? 'text-accent-soft' : 'text-ink'}`}
      >
        {section.label}
      </h2>
      {VAGUE_NOTE[section.kind] && (
        <span className="rounded-full border border-dashed border-accent/40 px-2.5 py-0.5 text-xs text-accent-soft/80">
          {VAGUE_NOTE[section.kind]}
        </span>
      )}
      <span className="ml-auto text-xs tabular-nums text-ink-faint">{section.games.length}</span>
    </header>
  );
}

function TimelineSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-6" aria-busy="true" aria-label="Loading releases">
      <div className="h-7 w-40 animate-pulse rounded bg-surface-2" />
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-surface" />
        ))}
      </div>
    </div>
  );
}

export function StateMessage({ title, body }: { title: string; body?: string }) {
  return (
    <div className="mx-auto mt-20 max-w-md px-6 text-center">
      <p className="font-display text-lg font-semibold">{title}</p>
      {body && <p className="mt-2 text-sm text-ink-muted">{body}</p>}
    </div>
  );
}
