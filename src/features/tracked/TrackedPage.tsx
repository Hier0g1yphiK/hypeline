import { useMemo } from 'react';
import { Link } from 'react-router';
import { Cover } from '@/components/Cover.tsx';
import { StarIcon } from '@/components/icons.tsx';
import { StarToggle } from '@/components/TrackButton.tsx';
import { CHANGE_FEED_DAYS, useCatalogue, useDateChanges, useGames, useGamesByIds, useSetTracked, useTracked } from '@/data/hooks.ts';
import type { DateChange, Game, Platform } from '@/data/types.ts';
import { StateMessage } from '@/features/timeline/TimelinePage.tsx';
import { localToday } from '@/features/timeline/timeline.ts';
import { cardDate, countdown, longDate } from '@/lib/format.ts';
import { PLATFORM_ORDER, PLATFORM_SHORT } from '@/lib/igdb.ts';
import { describeChange, type ChangeKind } from './changes.ts';
import { sortTracked } from './sortTracked.ts';

export function TrackedPage({ userId }: { userId: string }) {
  const tracked = useTracked(userId);
  const games = useGames();
  const catalogue = useCatalogue();
  const setTracked = useSetTracked(userId);

  const ids = useMemo(() => [...(tracked.data?.keys() ?? [])], [tracked.data]);
  const inWindow = useMemo(() => new Map((games.data ?? []).map((g) => [g.id, g])), [games.data]);
  const missing = useMemo(() => (games.data ? ids.filter((id) => !inWindow.has(id)) : []), [ids, inWindow, games.data]);
  const extra = useGamesByIds(missing);
  const changes = useDateChanges(userId, ids);

  if (tracked.error || games.error) return <StateMessage title="Couldn't load tracked games" body={(tracked.error ?? games.error)?.message} />;
  if (!tracked.data || !games.data) return null;

  const today = localToday();
  const all: Game[] = [
    ...ids.map((id) => inWindow.get(id)).filter((g): g is Game => !!g),
    ...(extra.data ?? []),
  ];
  const { upcoming, released } = sortTracked(all, today);
  const next = upcoming.find((g) => g.date_precision === 'day') ?? upcoming[0];
  const platforms = new Map((catalogue.data?.platforms ?? []).map((p) => [p.id, p]));
  const byId = new Map(all.map((g) => [g.id, g]));
  const untrack = (id: number) => setTracked.mutate({ gameId: id, tracked: false });

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
      <div className="flex items-baseline justify-between">
        <h1 className="font-display text-2xl font-bold tracking-tight">Tracked</h1>
        <p className="text-sm text-ink-muted"><span className="font-semibold tabular-nums text-ink">{ids.length}</span> games</p>
      </div>

      {ids.length === 0 ? (
        <div className="mt-16 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-amber-300/30 bg-amber-300/10 text-amber-200">
            <StarIcon width={26} height={26} />
          </span>
          <p className="mt-4 font-display text-lg font-semibold">Nothing tracked yet</p>
          <p className="mt-1 text-sm text-ink-muted">Tap the star on any game to follow it. You'll get a countdown, and you'll hear about delays.</p>
          <Link to="/" className="mt-5 inline-block rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white shadow-glow">Browse the timeline</Link>
        </div>
      ) : (
        <>
          {next && <NextUp game={next} today={today} />}

          {changes.data && changes.data.length > 0 && (
            <ChangeFeed changes={changes.data} games={byId} />
          )}

          <section className="mt-10">
            <h2 className="font-display text-base font-semibold">Upcoming</h2>
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface/50">
              {upcoming.map((g) => (
                <TrackedRow key={g.id} game={g} today={today} platforms={platforms} onUntrack={untrack} />
              ))}
              {upcoming.length === 0 && <li className="p-4 text-sm text-ink-muted">Everything you track is already out.</li>}
            </ul>
          </section>

          {released.length > 0 && (
            <section className="mt-10">
              <h2 className="font-display text-base font-semibold">Out now</h2>
              <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface/30">
                {released.map((g) => (
                  <TrackedRow key={g.id} game={g} today={today} platforms={platforms} onUntrack={untrack} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function NextUp({ game, today }: { game: Game; today: string }) {
  const cd = countdown(game, today);
  return (
    <Link
      to={`/game/${game.id}`}
      className="relative mt-6 flex items-center gap-4 overflow-hidden rounded-2xl border border-accent/30 bg-surface p-4 shadow-glow sm:gap-6 sm:p-5"
    >
      <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-accent/20 blur-3xl" aria-hidden />
      <Cover imageId={game.cover_image_id} name={game.name} className="aspect-[3/4] w-20 shrink-0 rounded-lg sm:w-24" />
      <div className="min-w-0 flex-1">
        <p className="text-xs uppercase tracking-wider text-accent-soft">Next up</p>
        <p className="mt-1 truncate font-display text-xl font-bold sm:text-2xl">{game.name}</p>
        <p className="mt-0.5 text-sm text-ink-muted">{longDate(game)}</p>
      </div>
      {cd && (
        <div className="shrink-0 text-right">
          <p className="font-display text-4xl font-bold tabular-nums leading-none text-cyan sm:text-5xl">{cd.value}</p>
          <p className="mt-1 text-sm text-cyan/80">{cd.unit}</p>
        </div>
      )}
    </Link>
  );
}

const KIND_STYLE: Record<ChangeKind, string> = {
  delayed: 'bg-ember/15 text-ember',
  tba: 'bg-ember/15 text-ember',
  earlier: 'bg-emerald-400/15 text-emerald-300',
  dated: 'bg-cyan/15 text-cyan',
  vaguer: 'bg-surface-2 text-ink-muted',
};

function ChangeFeed({ changes, games }: { changes: DateChange[]; games: Map<number, Game> }) {
  return (
    <section className="mt-10" aria-labelledby="changes-h">
      <h2 id="changes-h" className="font-display text-base font-semibold">Recently delayed / changed</h2>
      <p className="mt-0.5 text-xs text-ink-faint">Release date changes spotted by the daily sync in the last {CHANGE_FEED_DAYS} days.</p>
      <ul className="mt-3 space-y-2">
        {changes.map((c) => {
          const g = games.get(c.game_id);
          const d = describeChange(c);
          return (
            <li key={c.id}>
              <Link to={`/game/${c.game_id}`} className="flex items-center gap-3 rounded-xl border border-line bg-surface/60 p-3 hover:border-line-strong">
                <Cover imageId={g?.cover_image_id ?? null} name={g?.name ?? '?'} className="aspect-[3/4] w-10 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{g?.name ?? `Game #${c.game_id}`}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    <span className="line-through decoration-ink-faint">{d.from}</span> → <span className="text-ink">{d.to}</span>
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${KIND_STYLE[d.kind]}`}>{d.headline}</span>
                  <p className="mt-1 text-[11px] text-ink-faint">{new Date(c.detected_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TrackedRow({
  game,
  today,
  platforms,
  onUntrack,
}: {
  game: Game;
  today: string;
  platforms: Map<number, Platform>;
  onUntrack: (id: number) => void;
}) {
  const cd = countdown(game, today);
  const plats = [...new Set(
    game.platform_ids
      .map((id) => platforms.get(id))
      .filter((p): p is Platform => !!p && PLATFORM_ORDER.slice(0, 4).includes(p.slug))
      .map((p) => PLATFORM_SHORT[p.slug] ?? p.name),
  )];
  return (
    <li className="relative flex items-center gap-3 p-3 hover:bg-surface-2/50">
      <Cover imageId={game.cover_image_id} name={game.name} className="aspect-[3/4] w-12 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1">
        <Link to={`/game/${game.id}`} className="block truncate font-semibold after:absolute after:inset-0">
          {game.name}
        </Link>
        <p className="mt-0.5 truncate text-xs text-ink-muted">
          {cardDate(game)}
          {plats.length > 0 && <span className="text-ink-faint"> · {plats.join(' · ')}</span>}
        </p>
      </div>
      {cd && (
        <span className={`shrink-0 rounded-lg px-2.5 py-1 text-sm font-semibold tabular-nums ${cd.short === 'Out' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-cyan/10 text-cyan'}`}>
          {cd.short}
        </span>
      )}
      <StarToggle tracked label={game.name} onToggle={() => onUntrack(game.id)} className="relative z-10 shrink-0" />
    </li>
  );
}
