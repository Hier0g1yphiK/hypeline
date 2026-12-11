import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { lazy, Suspense, type ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth, useProfile, type AuthState } from '@/data/hooks.ts';
import { persistOptions, queryClient } from '@/data/queryClient.ts';
import { AuthCallbackPage } from '@/features/auth/AuthCallbackPage.tsx';
import { SignInPage } from '@/features/auth/SignInPage.tsx';
import { StateMessage, TimelinePage } from '@/features/timeline/TimelinePage.tsx';
import { AppShell } from './AppShell.tsx';
import { DesktopSync, DragStrip, TauriShell } from './DesktopBridge.tsx';

// The timeline is the landing page and ships in the main bundle; other pages load on demand
// (and are precached by the service worker, so they still open offline).
const named = <K extends string>(load: () => Promise<Record<K, ComponentType<any>>>, key: K) =>
  lazy(() => load().then((m) => ({ default: m[key] })));
const CalendarPage = named(() => import('@/features/calendar/CalendarPage.tsx'), 'CalendarPage');
const GameDetailPage = named(() => import('@/features/game/GameDetailPage.tsx'), 'GameDetailPage');
const OnboardingPage = named(() => import('@/features/onboarding/OnboardingPage.tsx'), 'OnboardingPage');
const SettingsPage = named(() => import('@/features/settings/SettingsPage.tsx'), 'SettingsPage');
const TrackedPage = named(() => import('@/features/tracked/TrackedPage.tsx'), 'TrackedPage');

export function App() {
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <BrowserRouter>
        <TauriShell />
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="*" element={<AuthGate />} />
        </Routes>
      </BrowserRouter>
    </PersistQueryClientProvider>
  );
}

function AuthGate() {
  const auth = useAuth();
  if (auth.status === 'loading') return <Splash />;
  if (auth.status === 'signed-out') return <SignInPage />;
  return <SignedIn auth={auth} />;
}

function SignedIn({ auth }: { auth: Extract<AuthState, { status: 'signed-in' }> }) {
  const profile = useProfile(auth.userId);
  const { pathname } = useLocation();

  if (profile.error) return <StateMessage title="Couldn't load your profile" body={profile.error.message} />;
  if (!profile.data) return <Splash />;
  const onboarded = profile.data.onboarded_at !== null;

  return (
    <Suspense fallback={<Splash />}>
      <DesktopSync userId={auth.userId} />
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage userId={auth.userId} />} />
        <Route element={onboarded || pathname === '/onboarding' ? <AppShell /> : <Navigate to="/onboarding" replace />}>
          <Route index element={<TimelinePage userId={auth.userId} />} />
          <Route path="calendar" element={<CalendarPage userId={auth.userId} />} />
          <Route path="game/:id" element={<GameDetailPage userId={auth.userId} />} />
          <Route path="tracked" element={<TrackedPage userId={auth.userId} />} />
          <Route path="settings" element={<SettingsPage auth={auth} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center text-ink-faint">
      <DragStrip />
      Loading…
    </div>
  );
}
