import { DragStrip } from '@/app/DesktopBridge.tsx';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { supabase } from '@/lib/supabase.ts';

/**
 * Magic-link landing page. With PKCE + detectSessionInUrl the Supabase client exchanges
 * `?code=` on load; we wait for the session, then go home. Errors come back as
 * `?error_description=` (e.g. an expired link).
 */
export function AuthCallbackPage() {
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search + window.location.hash.replace(/^#/, '&'));
  const [error, setError] = useState<string | null>(params.get('error_description'));

  useEffect(() => {
    if (!supabase || error) return;
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session) navigate('/', { replace: true });
    });
    supabase.auth.getSession().then(({ data: d, error: e }) => {
      if (e) setError(e.message);
      else if (d.session) navigate('/', { replace: true });
    });
    const timeout = setTimeout(() => setError('This sign-in link is invalid or has expired.'), 10_000);
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, [error, navigate]);

  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <DragStrip />
      {error ? (
        <div>
          <p className="font-display text-lg font-semibold">Couldn't sign you in</p>
          <p className="mt-2 text-sm text-ink-muted">{error}</p>
          <Link to="/" className="mt-5 inline-block text-sm text-accent-soft hover:underline">Request a new link</Link>
        </div>
      ) : (
        <p className="text-ink-muted">Signing you in…</p>
      )}
    </div>
  );
}
