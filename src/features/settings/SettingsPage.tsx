import { HYPE_TIERS, type HypeTier } from '@shared/hype/config.ts';
import { useMemo, type ReactNode } from 'react';
import { GenrePicker, PlatformPicker } from '@/components/Pickers.tsx';
import { Link } from 'react-router';
import { Cover } from '@/components/Cover.tsx';
import { EyeOffIcon, PinIcon } from '@/components/icons.tsx';
import {
  signOut,
  useCatalogue,
  useGames,
  useGamesByIds,
  useOverrides,
  useProfile,
  useSetOverride,
  useUpdateProfile,
  type AuthState,
} from '@/data/hooks.ts';
import type { OverrideAction } from '@/data/types.ts';
import { filterGames, localToday } from '@/features/timeline/timeline.ts';
import { IS_DEMO } from '@/lib/env.ts';

/** Slider order: left = strictest. */
const TIERS: { tier: HypeTier; label: string; blurb: string }[] = [
  { tier: 'blockbuster', label: 'Blockbusters only', blurb: 'Just the giants everyone is waiting for.' },
  { tier: 'notable', label: 'Notable', blurb: 'The big and the buzzy. The default.' },
  { tier: 'everything', label: 'Everything-ish', blurb: 'Adds well-followed mid-size releases. Still no long tail.' },
];

export function SettingsPage({ auth }: { auth: Extract<AuthState, { status: 'signed-in' }> }) {
  const { userId } = auth;
  const catalogue = useCatalogue();
  const games = useGames();
  const profile = useProfile(userId);
  const overrides = useOverrides(userId);
  const update = useUpdateProfile(userId);

  const today = localToday();
  const p = profile.data;

  // How many releases each tier would show with the current genre/platform choices.
  const tierCounts = useMemo(() => {
    if (!games.data || !p || !overrides.data) return null;
    const genreIds = p.favorite_genre_ids.length ? new Set(p.favorite_genre_ids) : null;
    const platformIds = p.platform_ids.length ? new Set(p.platform_ids) : null;
    return Object.fromEntries(
      TIERS.map(({ tier }) => [tier, filterGames(games.data, { tier, genreIds, platformIds, overrides: overrides.data, today }).length]),
    ) as Record<HypeTier, number>;
  }, [games.data, p, overrides.data, today]);

  const genreCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const g of games.data ?? []) for (const id of g.genre_ids) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [games.data]);

  if (!p || !catalogue.data) return null;
  const tierIndex = TIERS.findIndex((t) => t.tier === p.hype_tier);
  const current = TIERS[tierIndex]!;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6">
      <h1 className="font-display text-2xl font-bold tracking-tight">Settings</h1>

      <Section title="Hype filter" description="How big a release has to be to make your timeline.">
        <div className="rounded-2xl border border-line bg-surface/70 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-display text-lg font-semibold">{current.label}</p>
            {tierCounts && (
              <p className="text-sm text-ink-muted">
                <span className="font-semibold tabular-nums text-ink">{tierCounts[current.tier]}</span> releases
              </p>
            )}
          </div>
          <p className="mt-1 text-sm text-ink-muted">{current.blurb}</p>

          <input
            type="range"
            min={0}
            max={TIERS.length - 1}
            step={1}
            value={tierIndex}
            onChange={(e) => update.mutate({ hype_tier: TIERS[Number(e.target.value)]!.tier })}
            aria-label="Hype filter"
            aria-valuetext={current.label}
            className="mt-5 w-full accent-[var(--color-accent)]"
          />
          <div className="mt-2 grid grid-cols-3 text-xs text-ink-muted">
            {TIERS.map((t, i) => (
              <button
                key={t.tier}
                type="button"
                onClick={() => update.mutate({ hype_tier: t.tier })}
                className={`${i === 0 ? 'text-left' : i === 1 ? 'text-center' : 'text-right'} ${t.tier === p.hype_tier ? 'text-accent-soft' : 'hover:text-ink'}`}
              >
                {t.label}
                {tierCounts && <span className="block tabular-nums text-ink-faint">{tierCounts[t.tier]} · score ≥ {HYPE_TIERS[t.tier]}</span>}
              </button>
            ))}
          </div>
        </div>
      </Section>

      <Section title="Favourite genres" description="Your timeline starts filtered to these. None selected means all genres.">
        <GenrePicker
          genres={catalogue.data.genres}
          selected={p.favorite_genre_ids}
          onChange={(ids) => update.mutate({ favorite_genre_ids: ids })}
          counts={genreCounts}
        />
      </Section>

      <Section title="Platforms" description="Only show games coming to these. None selected means all platforms.">
        <PlatformPicker
          platforms={catalogue.data.platforms}
          selected={p.platform_ids}
          onChange={(ids) => update.mutate({ platform_ids: ids })}
        />
      </Section>

      <Section title="Pinned & hidden" description="Games you've forced on or off your timeline, whatever their hype score.">
        <OverridesList userId={userId} />
      </Section>

      <Section title="Account">
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface/70 p-5">
          {IS_DEMO ? (
            <p className="text-sm text-ink-muted">
              Demo mode: local data, settings saved in this browser. Add Supabase keys to <code className="text-ink">.env</code> to sign in.
            </p>
          ) : (
            <>
              <p className="min-w-0 truncate text-sm text-ink-muted">
                Signed in as <span className="text-ink">{auth.email}</span>
              </p>
              <button type="button" onClick={() => signOut()} className="shrink-0 rounded-lg border border-line px-3 py-1.5 text-sm hover:border-line-strong">
                Sign out
              </button>
            </>
          )}
        </div>
      </Section>

      {update.error && <p role="alert" className="mt-4 text-sm text-ember">Couldn't save: {update.error.message}</p>}
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="font-display text-base font-semibold">{title}</h2>
      {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function OverridesList({ userId }: { userId: string }) {
  const overrides = useOverrides(userId);
  const setOverride = useSetOverride(userId);
  const ids = [...(overrides.data?.keys() ?? [])];
  const games = useGamesByIds(ids);

  if (!overrides.data) return null;
  if (ids.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line p-5 text-sm text-ink-muted">
        None yet. Open any game and choose <span className="text-ink">Always show</span> or <span className="text-ink">Never show</span>.
      </p>
    );
  }

  const rows = (games.data ?? [])
    .map((g) => ({ game: g, action: overrides.data.get(g.id) as OverrideAction }))
    .sort((a, b) => a.action.localeCompare(b.action) || a.game.name.localeCompare(b.game.name));

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface/50">
      {rows.map(({ game, action }) => (
        <li key={game.id} className="flex items-center gap-3 p-3">
          <Cover imageId={game.cover_image_id} name={game.name} className="aspect-[3/4] w-9 shrink-0 rounded" />
          <Link to={`/game/${game.id}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:text-accent-soft">
            {game.name}
          </Link>
          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs ${action === 'pin' ? 'bg-accent/15 text-accent-soft' : 'bg-ember/15 text-ember'}`}>
            {action === 'pin' ? <PinIcon width={12} height={12} /> : <EyeOffIcon width={12} height={12} />}
            {action === 'pin' ? 'Pinned' : 'Hidden'}
          </span>
          <button
            type="button"
            onClick={() => setOverride.mutate({ gameId: game.id, action: null })}
            className="shrink-0 rounded-lg border border-line px-2.5 py-1 text-xs text-ink-muted hover:border-line-strong hover:text-ink"
          >
            Reset
          </button>
        </li>
      ))}
    </ul>
  );
}
