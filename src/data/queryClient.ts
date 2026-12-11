/**
 * React Query client + offline persistence.
 *
 * The query cache is saved to localStorage, so the PWA opens with your timeline,
 * tracked list and calendar even with no network. Supabase calls aren't cached by the
 * service worker (they're per-user and authenticated); this is the offline data layer.
 * The cache is wiped on sign-out.
 */
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';

const DAY = 24 * 60 * 60 * 1000;
const CACHE_KEY = 'hypeline.cache';
/** Bump when cached shapes change, to discard old caches. */
const CACHE_VERSION = 'v1';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      // Must be at least the persister's maxAge, or restored data is dropped straight away.
      gcTime: 7 * DAY,
    },
  },
});

// Maps (tracked games, overrides) don't survive JSON.stringify; tag them.
export const cacheReplacer = (_k: string, v: unknown) => (v instanceof Map ? { __map: [...v] } : v);
export const cacheReviver = (_k: string, v: unknown) =>
  v && typeof v === 'object' && '__map' in v ? new Map((v as { __map: [unknown, unknown][] }).__map) : v;

const persister = createSyncStoragePersister({
  storage: typeof window === 'undefined' ? undefined : window.localStorage,
  key: CACHE_KEY,
  serialize: (data) => JSON.stringify(data, cacheReplacer),
  deserialize: (raw) => JSON.parse(raw, cacheReviver),
  throttleTime: 2000,
});

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: 7 * DAY,
  buster: CACHE_VERSION,
};

/** Forget every cached query, in memory and on disk (sign-out). */
export function clearCache() {
  queryClient.clear();
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* storage unavailable */
  }
}
