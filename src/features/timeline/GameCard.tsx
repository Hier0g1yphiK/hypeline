import { HYPE_TIERS } from '@shared/hype/config.ts';
import { memo } from 'react';
import { Link } from 'react-router';
import { Cover } from '@/components/Cover.tsx';
import { FlameIcon, PinIcon } from '@/components/icons.tsx';
import { StarToggle } from '@/components/TrackButton.tsx';
import type { Game, NamedRef, OverrideAction, Platform } from '@/data/types.ts';
import { cardDate, soonLabel } from '@/lib/format.ts';
import { PLATFORM_ORDER, PLATFORM_SHORT } from '@/lib/igdb.ts';

export interface CardLookups {
  genres: Map<number, NamedRef>;
  platforms: Map<number, Platform>;
}

function platformLabels(ids: number[], platforms: Map<number, Platform>): string[] {
  const known = ids.map((id) => platforms.get(id)).filter((p): p is Platform => !!p);
  const rank = (p: Platform) => {
    const i = PLATFORM_ORDER.indexOf(p.slug);
    return i === -1 ? 99 : i;
  };
  return [...new Set(known.sort((a, b) => rank(a) - rank(b)).map((p) => PLATFORM_SHORT[p.slug] ?? p.name))];
}

/** Shortened IGDB genre names so tags stay one line. */
const GENRE_SHORT: Record<string, string> = {
  'role-playing-rpg': 'RPG',
  'hack-and-slash-beat-em-up': 'Hack & slash',
  'turn-based-strategy-tbs': 'Turn-based',
  'real-time-strategy-rts': 'RTS',
  'point-and-click': 'Point & click',
  'massively-multiplayer-online-mmo': 'MMO',
};
export const genreLabel = (g: NamedRef) => GENRE_SHORT[g.slug] ?? g.name.replace(/\s*\(.*\)$/, '');

export const GameCard = memo(function GameCard({
  game,
  lookups,
  today,
  override,
  tracked,
  onToggleTrack,
}: {
  game: Game;
  lookups: CardLookups;
  today: string;
  override?: OverrideAction;
  tracked: boolean;
  onToggleTrack: (gameId: number, tracked: boolean) => void;
}) {
  const blockbuster = game.hype_score >= HYPE_TIERS.blockbuster;
  const soon = soonLabel(game, today);
  const plats = platformLabels(game.platform_ids, lookups.platforms);
  const genres = game.genre_ids.map((id) => lookups.genres.get(id)).filter((g): g is NamedRef => !!g).slice(0, 2);

  const href = `/game/${game.id}`;
  return (
    <article className="group flex min-w-0 flex-col">
      <div className="relative">
        <Link
          to={href}
          aria-label={game.name}
          className={`relative block aspect-[3/4] overflow-hidden rounded-xl border bg-surface transition-[transform,box-shadow] duration-300 group-hover:-translate-y-0.5
            ${blockbuster ? 'border-ember/40 shadow-glow-ember' : 'border-line group-hover:shadow-glow'}`}
        >
          <Cover imageId={game.cover_image_id} name={game.name} className="absolute inset-0 h-full w-full" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-void/95 via-void/50 to-transparent" />

          <div className="absolute left-2 right-10 top-2 flex flex-col items-start gap-1">
            <span className="rounded-md bg-void/75 px-2 py-0.5 text-[11px] font-medium tracking-wide text-ink backdrop-blur-md">
              {cardDate(game)}
            </span>
            {soon && <span className="rounded-md bg-cyan/90 px-2 py-0.5 text-[11px] font-semibold text-void">{soon}</span>}
          </div>

          <div className="absolute right-2 top-2 flex gap-1">
            {override === 'pin' && (
              <span className="grid size-6 place-items-center rounded-md bg-accent/80 text-white backdrop-blur-md" title="Pinned">
                <PinIcon width={14} height={14} />
              </span>
            )}
            {blockbuster && (
              <span className="grid size-6 place-items-center rounded-md bg-ember/90 text-void" title="Blockbuster">
                <FlameIcon width={15} height={15} />
              </span>
            )}
          </div>

          <p className="absolute bottom-0 left-0 right-12 truncate p-2.5 pb-3.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            {plats.join(' · ') || ' '}
          </p>
        </Link>
        {/* Sibling of the link, not inside it: no nested interactive elements. */}
        <StarToggle
          tracked={tracked}
          label={game.name}
          onToggle={() => onToggleTrack(game.id, !tracked)}
          className="absolute bottom-2 right-2 transition-transform group-hover:-translate-y-0.5"
        />
      </div>

      <Link to={href} tabIndex={-1} className="mt-2 line-clamp-2 text-sm font-semibold leading-snug text-ink hover:text-accent-soft">
        {game.name}
      </Link>
      {genres.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {genres.map((g) => (
            <span key={g.id} className="rounded border border-line px-1.5 py-px text-[11px] text-ink-muted">
              {genreLabel(g)}
            </span>
          ))}
        </div>
      )}
    </article>
  );
});
