import { Chip } from '@/components/Chip.tsx';
import type { NamedRef, Platform } from '@/data/types.ts';
import { genreLabel } from '@/features/timeline/GameCard.tsx';
import { PLATFORM_ORDER, PLATFORM_SHORT } from '@/lib/igdb.ts';

const toggle = (ids: number[], id: number) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

export function GenrePicker({
  genres,
  selected,
  onChange,
  counts,
}: {
  genres: NamedRef[];
  selected: number[];
  onChange: (ids: number[]) => void;
  counts?: Map<number, number>;
}) {
  const sorted = [...genres].sort(
    (a, b) => (counts?.get(b.id) ?? 0) - (counts?.get(a.id) ?? 0) || a.name.localeCompare(b.name),
  );
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Favourite genres">
      {sorted.map((g) => (
        <Chip key={g.id} selected={selected.includes(g.id)} showCheck count={counts?.get(g.id)} onClick={() => onChange(toggle(selected, g.id))}>
          {genreLabel(g)}
        </Chip>
      ))}
    </div>
  );
}

/** The four platforms offered in onboarding/settings (spec: PC, PS5, Xbox Series, Switch 2). */
export function majorPlatforms(platforms: Platform[]): Platform[] {
  return platforms.filter((p) => p.is_major).sort((a, b) => PLATFORM_ORDER.indexOf(a.slug) - PLATFORM_ORDER.indexOf(b.slug));
}

export function PlatformPicker({
  platforms,
  selected,
  onChange,
}: {
  platforms: Platform[];
  selected: number[];
  onChange: (ids: number[]) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Platforms">
      {majorPlatforms(platforms).map((p) => {
        const on = selected.includes(p.id);
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(toggle(selected, p.id))}
            className={`rounded-xl border px-4 py-4 text-left transition-colors ${
              on ? 'border-accent/60 bg-accent/15 shadow-glow' : 'border-line bg-surface/60 hover:border-line-strong'
            }`}
          >
            <span className="block font-display text-base font-semibold">{PLATFORM_SHORT[p.slug] ?? p.name}</span>
            <span className="mt-0.5 block text-xs text-ink-muted">{p.name}</span>
          </button>
        );
      })}
    </div>
  );
}
