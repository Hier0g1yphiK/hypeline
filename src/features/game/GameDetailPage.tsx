import { HYPE_TIERS } from '@shared/hype/config.ts';
import { tierOf } from '@shared/hype/score.ts';
import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Cover } from '@/components/Cover.tsx';
import { ArrowLeftIcon, ExternalIcon, EyeOffIcon, FlameIcon, PinIcon } from '@/components/icons.tsx';
import { TrackButton } from '@/components/TrackButton.tsx';
import {
  useCatalogue,
  useGames,
  useGamesByIds,
  useOverrides,
  useSetOverride,
  useSetTracked,
  useTracked,
} from '@/data/hooks.ts';
import type { Game, NamedRef, OverrideAction } from '@/data/types.ts';
import { genreLabel } from '@/features/timeline/GameCard.tsx';
import { StateMessage } from '@/features/timeline/TimelinePage.tsx';
import { localToday } from '@/features/timeline/timeline.ts';
import { countdown, longDate } from '@/lib/format.ts';
import { igdbImage, PLATFORM_ORDER, PLATFORM_SHORT } from '@/lib/igdb.ts';
import { Trailer } from './Trailer.tsx';

export function GameDetailPage({ userId }: { userId: string }) {
  const { id } = useParams();
  const gameId = Number(id);
  const games = useGames();
  const inWindow = games.data?.find((g) => g.id === gameId);
  // Fall back to a direct fetch for games outside the sync window (e.g. released, tracked).
  const direct = useGamesByIds(games.data && !inWindow && Number.isFinite(gameId) ? [gameId] : []);
  const game = inWindow ?? direct.data?.[0];

  if (!Number.isFinite(gameId)) return <StateMessage title="Game not found" />;
  if (games.error) return <StateMessage title="Couldn't load this game" body={games.error.message} />;
  if (!game) {
    const settled = games.data && (inWindow || direct.isFetched || direct.isError);
    return settled ? <StateMessage title="Game not found" body="It may have been removed from IGDB or dropped out of the sync." /> : <DetailSkeleton />;
  }
  return <GameDetail game={game} userId={userId} />;
}

function GameDetail({ game, userId }: { game: Game; userId: string }) {
  const navigate = useNavigate();
  const catalogue = useCatalogue();
  const tracked = useTracked(userId);
  const overrides = useOverrides(userId);
  const setTracked = useSetTracked(userId);
  const setOverride = useSetOverride(userId);

  const today = localToday();
  const cd = countdown(game, today);
  const isTracked = tracked.data?.has(game.id) ?? false;
  const override = overrides.data?.get(game.id) ?? null;

  const genres = new Map((catalogue.data?.genres ?? []).map((g) => [g.id, g]));
  const themes = new Map((catalogue.data?.themes ?? []).map((t) => [t.id, t]));
  const platforms = new Map((catalogue.data?.platforms ?? []).map((p) => [p.id, p]));
  const platformList = game.platform_ids
    .map((id) => platforms.get(id))
    .filter((p) => !!p)
    .sort((a, b) => rank(a!.slug) - rank(b!.slug));
  const tags = [
    ...game.genre_ids.map((id) => genres.get(id)).filter((g): g is NamedRef => !!g).map(genreLabel),
    ...game.theme_ids.map((id) => themes.get(id)?.name).filter((t): t is string => !!t),
  ];

  const tier = tierOf({ hypeScore: game.hype_score, gameType: game.game_type, gameStatus: game.game_status, datePrecision: game.date_precision });

  return (
    <article className="relative">
      {/* Blurred cover backdrop */}
      {game.cover_image_id && (
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[28rem] overflow-hidden" aria-hidden>
          <img src={igdbImage(game.cover_image_id, 'cover_big')} crossOrigin="anonymous" alt="" className="h-full w-full scale-125 object-cover opacity-25 blur-3xl" />
          <div className="absolute inset-0 bg-gradient-to-b from-void/30 via-void/70 to-void" />
        </div>
      )}

      <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-4 sm:px-6">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-ink-muted hover:text-ink"
        >
          <ArrowLeftIcon width={16} height={16} /> Back
        </button>

        <div className="mt-4 grid gap-6 sm:grid-cols-[220px_1fr] sm:gap-8 lg:grid-cols-[260px_1fr]">
          <div className="mx-auto w-44 sm:w-full">
            <div className={`aspect-[3/4] overflow-hidden rounded-2xl border ${game.hype_score >= HYPE_TIERS.blockbuster ? 'border-ember/40 shadow-glow-ember' : 'border-line shadow-glow'}`}>
              <Cover imageId={game.cover_image_id} name={game.name} className="h-full w-full" />
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {tier === 'blockbuster' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-ember/15 px-2.5 py-0.5 text-xs font-medium text-ember">
                  <FlameIcon width={13} height={13} /> Blockbuster
                </span>
              )}
              {game.game_type !== 'main_game' && (
                <span className="rounded-full border border-line px-2.5 py-0.5 text-xs capitalize text-ink-muted">{game.game_type.replace(/_/g, ' ')}</span>
              )}
            </div>
            <h1 className="mt-2 font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{game.name}</h1>
            {(game.developer || game.publisher) && (
              <p className="mt-2 text-sm text-ink-muted">
                {game.developer && <span>by <span className="text-ink">{game.developer}</span></span>}
                {game.developer && game.publisher && game.publisher !== game.developer && ' · '}
                {game.publisher && game.publisher !== game.developer && <span>published by <span className="text-ink">{game.publisher}</span></span>}
              </p>
            )}

            {/* Date + countdown */}
            <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-ink-faint">Release</p>
                <p className="mt-1 font-display text-lg font-semibold">{longDate(game)}</p>
                {game.date_precision !== 'day' && game.date_precision !== 'tba' && (
                  <p className="text-xs text-accent-soft/80">Exact date not announced</p>
                )}
              </div>
              {cd && (
                <div className="rounded-xl border border-cyan/25 bg-cyan/5 px-4 py-2">
                  <span className="font-display text-2xl font-bold tabular-nums text-cyan">{cd.value}</span>
                  {cd.unit && <span className="ml-1.5 text-sm text-cyan/80">{cd.unit}</span>}
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <TrackButton tracked={isTracked} onToggle={() => setTracked.mutate({ gameId: game.id, tracked: !isTracked })} />
              <OverrideControl value={override} onChange={(action) => setOverride.mutate({ gameId: game.id, action })} />
            </div>

            {platformList.length > 0 && (
              <Field label="Platforms">
                <div className="flex flex-wrap gap-1.5">
                  {platformList.map((p) => (
                    <span key={p!.id} className="rounded-md border border-line bg-surface/60 px-2 py-1 text-xs" title={p!.name}>
                      {PLATFORM_SHORT[p!.slug] ?? p!.name}
                    </span>
                  ))}
                </div>
              </Field>
            )}
            {tags.length > 0 && (
              <Field label="Genres & themes">
                <p className="text-sm text-ink-muted">{tags.join(' · ')}</p>
              </Field>
            )}
          </div>
        </div>

        {game.video_ids.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-3 font-display text-lg font-semibold">Trailer</h2>
            <Trailer key={game.id} videoIds={game.video_ids} title={game.name} />
          </section>
        )}

        {game.summary && (
          <section className="mt-10 max-w-3xl">
            <h2 className="mb-3 font-display text-lg font-semibold">About</h2>
            <p className="whitespace-pre-line leading-relaxed text-ink/85">{game.summary}</p>
          </section>
        )}

        <section className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-line bg-surface/60 p-5 text-sm">
          <Stat label="Hype score" value={String(game.hype_score)} />
          <Stat label="IGDB hypes" value={game.hypes.toLocaleString()} />
          <Stat label="Want to play" value={game.follows.toLocaleString()} hint="IGDB PopScore, per million" />
          {game.igdb_url && (
            <a href={game.igdb_url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1.5 text-accent-soft hover:underline">
              View on IGDB <ExternalIcon width={15} height={15} />
            </a>
          )}
        </section>
        <p className="mt-3 text-xs text-ink-faint">
          Game data from <a href="https://www.igdb.com" target="_blank" rel="noreferrer" className="underline">IGDB.com</a>.{' '}
          <Link to="/settings" className="underline">Hype filter settings</Link>
        </p>
      </div>
    </article>
  );
}

const rank = (slug: string) => {
  const i = PLATFORM_ORDER.indexOf(slug);
  return i === -1 ? 99 : i;
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <p className="mb-2 text-xs uppercase tracking-wider text-ink-faint">{label}</p>
      {children}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div title={hint}>
      <p className="text-xs text-ink-faint">{label}</p>
      <p className="font-display text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

const OVERRIDE_OPTIONS: { value: OverrideAction | null; label: string; icon?: ReactNode; title: string }[] = [
  { value: null, label: 'Auto', title: 'Show or hide based on the hype filter' },
  { value: 'pin', label: 'Always show', icon: <PinIcon width={14} height={14} />, title: 'Show regardless of hype score or filters' },
  { value: 'hide', label: 'Never show', icon: <EyeOffIcon width={14} height={14} />, title: 'Hide from your timeline' },
];

function OverrideControl({ value, onChange }: { value: OverrideAction | null; onChange: (v: OverrideAction | null) => void }) {
  return (
    <div className="inline-flex rounded-xl border border-line bg-surface/60 p-1" role="radiogroup" aria-label="Timeline visibility">
      {OVERRIDE_OPTIONS.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm transition-colors ${
              on ? (o.value === 'hide' ? 'bg-ember/15 text-ember' : 'bg-accent/20 text-ink') : 'text-ink-muted hover:text-ink'
            }`}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 pt-14 sm:grid-cols-[220px_1fr] sm:px-6" aria-busy="true">
      <div className="mx-auto aspect-[3/4] w-44 animate-pulse rounded-2xl bg-surface sm:w-full" />
      <div className="space-y-4">
        <div className="h-9 w-3/4 animate-pulse rounded bg-surface-2" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-surface-2" />
        <div className="h-12 w-40 animate-pulse rounded-xl bg-surface-2" />
      </div>
    </div>
  );
}
