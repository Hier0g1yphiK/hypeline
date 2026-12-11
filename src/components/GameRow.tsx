import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Game, Platform } from '@/data/types.ts';
import { cardDate } from '@/lib/format.ts';
import { PLATFORM_ORDER, PLATFORM_SHORT } from '@/lib/igdb.ts';
import { Cover } from './Cover.tsx';
import { StarToggle } from './TrackButton.tsx';

/** Major platforms only, short labels: keeps rows to one line. */
export function majorPlatformLabels(game: Game, platforms: Map<number, Platform>): string[] {
  const majors = PLATFORM_ORDER.slice(0, 4);
  return [
    ...new Set(
      game.platform_ids
        .map((id) => platforms.get(id))
        .filter((p): p is Platform => !!p && majors.includes(p.slug))
        .sort((a, b) => majors.indexOf(a.slug) - majors.indexOf(b.slug))
        .map((p) => PLATFORM_SHORT[p.slug] ?? p.name),
    ),
  ];
}

/**
 * List row: cover, name, date + platforms, an optional right-hand badge, and a track star.
 * The whole row is clickable (stretched link); the star sits above it.
 */
export function GameRow({
  game,
  platforms,
  tracked,
  onToggleTrack,
  badge,
  showDate = true,
}: {
  game: Game;
  platforms: Map<number, Platform>;
  tracked: boolean;
  onToggleTrack: (gameId: number, tracked: boolean) => void;
  badge?: ReactNode;
  showDate?: boolean;
}) {
  const plats = majorPlatformLabels(game, platforms);
  const meta = [showDate ? cardDate(game) : null, ...plats].filter(Boolean);
  return (
    <li className="relative flex items-center gap-3 p-3 hover:bg-surface-2/50">
      <Cover imageId={game.cover_image_id} name={game.name} className="aspect-[3/4] w-12 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1">
        <Link to={`/game/${game.id}`} className="block truncate font-semibold after:absolute after:inset-0">
          {game.name}
        </Link>
        {meta.length > 0 && <p className="mt-0.5 truncate text-xs text-ink-muted">{meta.join(' · ')}</p>}
      </div>
      {badge}
      <StarToggle tracked={tracked} label={game.name} onToggle={() => onToggleTrack(game.id, !tracked)} className="relative z-10 shrink-0" />
    </li>
  );
}
