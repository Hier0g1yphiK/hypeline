import { defineConfig } from 'cf/config';

/**
 * Production web app: an assets-only Worker serving the Vite build in ./dist.
 * Deploy with `npm run deploy`, which runs our own build (typecheck + service worker)
 * first, then `cf deploy ./dist`. No server-side code — data comes straight from Supabase.
 */
export default defineConfig({
  worker: {
    name: 'hypeline',
    compatibilityDate: '2026-12-11',
    assets: {
      // Client-side routes (/calendar, /game/123, /auth/callback…) fall back to index.html.
      notFoundHandling: 'single-page-application',
    },
  },
});
