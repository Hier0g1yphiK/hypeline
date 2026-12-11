import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth, useProfile, type AuthState } from '@/data/hooks.ts';
import { AuthCallbackPage } from '@/features/auth/AuthCallbackPage.tsx';
import { CalendarPage } from '@/features/calendar/CalendarPage.tsx';
import { GameDetailPage } from '@/features/game/GameDetailPage.tsx';
import { SignInPage } from '@/features/auth/SignInPage.tsx';
import { OnboardingPage } from '@/features/onboarding/OnboardingPage.tsx';
import { SettingsPage } from '@/features/settings/SettingsPage.tsx';
import { StateMessage, TimelinePage } from '@/features/timeline/TimelinePage.tsx';
import { TrackedPage } from '@/features/tracked/TrackedPage.tsx';
import { AppShell } from './AppShell.tsx';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="*" element={<AuthGate />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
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
  );
}

function Splash() {
  return <div className="grid min-h-dvh place-items-center text-ink-faint">Loading…</div>;
}
