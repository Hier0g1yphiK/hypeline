import { DragStrip } from '@/app/DesktopBridge.tsx';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { GenrePicker, PlatformPicker } from '@/components/Pickers.tsx';
import { LogoMark } from '@/components/icons.tsx';
import { useCatalogue, useGames, useProfile, useUpdateProfile } from '@/data/hooks.ts';

export function OnboardingPage({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const catalogue = useCatalogue();
  const games = useGames();
  const profile = useProfile(userId);
  const update = useUpdateProfile(userId);

  const [step, setStep] = useState<0 | 1>(0);
  const [genres, setGenres] = useState<number[] | null>(null);
  const [platforms, setPlatforms] = useState<number[] | null>(null);

  // Upcoming-release counts per genre, so people can see which choices matter.
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const g of games.data ?? []) for (const id of g.genre_ids) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [games.data]);

  if (!catalogue.data || !profile.data) return null;
  const selGenres = genres ?? profile.data.favorite_genre_ids;
  const selPlatforms = platforms ?? profile.data.platform_ids;

  async function finish() {
    await update.mutateAsync({
      favorite_genre_ids: selGenres,
      platform_ids: selPlatforms,
      onboarded_at: new Date().toISOString(),
    });
    navigate('/', { replace: true });
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+var(--titlebar-inset)+2rem)]">
      <DragStrip />
      <div className="flex items-center gap-2 text-accent-soft">
        <LogoMark width={20} height={20} />
        <span className="text-sm font-medium tracking-wide">Hypeline</span>
        <span className="ml-auto text-xs text-ink-faint">Step {step + 1} of 2</span>
      </div>

      {step === 0 ? (
        <>
          <h1 className="mt-8 font-display text-3xl font-bold tracking-tight">What do you play?</h1>
          <p className="mt-2 text-ink-muted">Pick your favourite genres. Your timeline starts filtered to these, and you can change them any time.</p>
          <div className="mt-8">
            <GenrePicker genres={catalogue.data.genres} selected={selGenres} onChange={setGenres} counts={counts} />
          </div>
        </>
      ) : (
        <>
          <h1 className="mt-8 font-display text-3xl font-bold tracking-tight">Where do you play?</h1>
          <p className="mt-2 text-ink-muted">Optional. Leave all off to see every platform.</p>
          <div className="mt-8">
            <PlatformPicker platforms={catalogue.data.platforms} selected={selPlatforms} onChange={setPlatforms} />
          </div>
        </>
      )}

      <div className="mt-auto flex items-center gap-3 pt-10">
        {step === 1 && (
          <button type="button" onClick={() => setStep(0)} className="rounded-xl px-4 py-3 text-ink-muted hover:text-ink">
            Back
          </button>
        )}
        <button
          type="button"
          disabled={update.isPending}
          onClick={() => (step === 0 ? setStep(1) : finish())}
          className="ml-auto rounded-xl bg-accent px-6 py-3 font-semibold text-white shadow-glow disabled:opacity-60"
        >
          {step === 0 ? (selGenres.length ? `Continue with ${selGenres.length}` : 'Skip: show all genres') : 'Show my timeline'}
        </button>
      </div>
      {update.error && <p role="alert" className="mt-3 text-right text-sm text-ember">{update.error.message}</p>}
    </div>
  );
}
