/// <reference lib="webworker" />
/**
 * Hypeline service worker (built by vite-plugin-pwa, injectManifest strategy).
 *
 * - Precaches the app shell, so the PWA opens offline.
 * - Caches IGDB covers and YouTube thumbnails (both served with CORS, so these are
 *   normal 200 responses, not opaque ones that eat storage quota).
 * - Does NOT cache Supabase API calls: they carry auth and per-user data. Offline data
 *   comes from the React Query cache persisted in localStorage instead.
 * - Shows web push notifications sent by the send-notifications Edge Function.
 */
import type { PushPayload } from '@shared/webpush.ts';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

const DAY = 24 * 60 * 60;

// New versions take over right away (registerType: 'autoUpdate').
self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Single-page app: every navigation gets index.html from the precache.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

registerRoute(
  ({ url }) => url.hostname === 'images.igdb.com',
  new CacheFirst({
    cacheName: 'igdb-images',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 800, maxAgeSeconds: 90 * DAY, purgeOnQuotaError: true }),
    ],
  }),
);

registerRoute(
  ({ url }) => url.hostname === 'i.ytimg.com',
  new CacheFirst({
    cacheName: 'youtube-thumbs',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 150, maxAgeSeconds: 30 * DAY, purgeOnQuotaError: true }),
    ],
  }),
);

// ── Push ───────────────────────────────────────────────────────────────────

self.addEventListener('push', (event) => {
  let data: Partial<PushPayload> = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title ?? 'Hypeline', {
      body: data.body ?? '',
      icon: data.icon ?? '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag, // same tag replaces an older notification for the same game
      data: { url: data.url ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data as { url?: string } | null)?.url ?? '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        await existing.navigate(target);
      } else {
        await self.clients.openWindow(target);
      }
    })(),
  );
});
