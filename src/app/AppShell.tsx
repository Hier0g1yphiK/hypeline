import { Suspense, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router';
import { CalendarIcon, LogoMark, SettingsIcon, StarIcon, TimelineIcon } from '@/components/icons.tsx';
import { IS_DEMO } from '@/lib/env.ts';

const NAV: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/', label: 'Timeline', icon: <TimelineIcon /> },
  { to: '/calendar', label: 'Calendar', icon: <CalendarIcon /> },
  { to: '/tracked', label: 'Tracked', icon: <StarIcon /> },
  { to: '/settings', label: 'Settings', icon: <SettingsIcon /> },
];

/**
 * Header (all sizes) + bottom tab bar (mobile). --header-h is used by sticky
 * sub-headers; --titlebar-inset reserves room for the macOS overlay title bar.
 */
export function AppShell() {
  // New pages start at the top; Back/Forward (POP) keep the browser's restored position.
  const { pathname } = useLocation();
  const navType = useNavigationType();
  const online = useOnline();
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navType]);

  return (
    <div className="min-h-dvh [--header-h:3.5rem]">
      {/* In the Mac app the header doubles as the title bar: empty space drags the window,
          and the left padding (html.tauri, see index.css) clears the traffic lights. */}
      <header
        data-tauri-drag-region
        className="sticky top-0 z-30 border-b border-line bg-void/75 pt-[calc(env(safe-area-inset-top)+var(--titlebar-inset))] backdrop-blur-xl"
      >
        <div data-tauri-drag-region className="app-header-row mx-auto flex h-[var(--header-h)] w-full max-w-7xl items-center gap-3 px-4 sm:px-6">
          <NavLink to="/" className="flex items-center gap-2" aria-label="Hypeline home">
            <span className="grid size-8 place-items-center rounded-xl border border-accent/40 bg-accent/10 text-accent-soft shadow-[0_0_24px_-6px_rgb(139_108_255/0.8)]">
              <LogoMark width={18} height={18} />
            </span>
            <span className="font-display text-lg font-bold tracking-tight">Hypeline</span>
          </NavLink>
          {IS_DEMO && (
            <span className="rounded-full border border-cyan/30 bg-cyan/10 px-2 py-0.5 text-[11px] font-medium text-cyan">Demo data</span>
          )}
          <nav className="ml-auto hidden gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors ${isActive ? 'bg-surface-2 text-ink' : 'text-ink-muted hover:text-ink'}`
                }
              >
                {n.icon}
                {n.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="pb-[calc(env(safe-area-inset-bottom)+4.5rem)] md:pb-0">
        {!online && (
          <div role="status" className="border-b border-amber-300/20 bg-amber-300/10 px-4 py-2 text-center text-xs text-amber-200">
            You're offline. Showing your saved data; changes will sync when you reconnect.
          </div>
        )}
        <Suspense fallback={<div className="grid min-h-[50dvh] place-items-center text-sm text-ink-faint">Loading…</div>}>
          <Outlet />
        </Suspense>
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-void/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
        aria-label="Main"
      >
        <div className="grid grid-cols-4">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 py-2.5 text-[11px] ${isActive ? 'text-accent-soft' : 'text-ink-faint'}`
              }
            >
              {n.icon}
              {n.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};
function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}
