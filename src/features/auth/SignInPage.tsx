import { DragStrip } from '@/app/DesktopBridge.tsx';
import { useState, type FormEvent } from 'react';
import { LogoMark } from '@/components/icons.tsx';
import { supabase } from '@/lib/supabase.ts';
import { isTauri } from '@/platform/index.ts';

/** Where the magic link returns. The Mac app uses its URL scheme (allow-listed in Supabase Auth). */
export const authRedirectUrl = () => (isTauri() ? 'hypeline://auth/callback' : `${window.location.origin}/auth/callback`);

export function SignInPage() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | { error: string }>('idle');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setState('sending');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: authRedirectUrl() },
    });
    setState(error ? { error: error.message } : 'sent');
  }

  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <DragStrip />
      <div className="w-full max-w-sm">
        <div className="mb-10 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl border border-accent/40 bg-accent/10 text-accent-soft shadow-glow">
            <LogoMark width={24} height={24} />
          </span>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">Hypeline</h1>
            <p className="text-sm text-ink-muted">The big releases, nothing else.</p>
          </div>
        </div>

        {state === 'sent' ? (
          <div className="rounded-2xl border border-line bg-surface/70 p-6">
            <p className="font-display text-lg font-semibold">Check your inbox</p>
            <p className="mt-2 text-sm text-ink-muted">
              We sent a sign-in link to <span className="text-ink">{email}</span>.{' '}
              {isTauri() ? 'Open it on this Mac and it will bring you back to Hypeline.' : 'Open it on this device.'}
            </p>
            <button type="button" onClick={() => setState('idle')} className="mt-5 text-sm text-accent-soft hover:underline">
              Use a different email
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="rounded-2xl border border-line bg-surface/70 p-6">
            <label htmlFor="email" className="text-sm font-medium">Email</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-2 w-full rounded-xl border border-line bg-void px-4 py-3 text-base outline-none placeholder:text-ink-faint focus:border-accent/60"
            />
            <button
              type="submit"
              disabled={state === 'sending'}
              className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-semibold text-white shadow-glow transition-opacity disabled:opacity-60"
            >
              {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
            </button>
            {typeof state === 'object' && <p role="alert" className="mt-3 text-sm text-ember">{state.error}</p>}
            <p className="mt-4 text-xs text-ink-faint">No password. The link signs you in, and creates your account the first time.</p>
          </form>
        )}
      </div>
    </div>
  );
}
