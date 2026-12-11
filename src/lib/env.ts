/** Public, build-time config. Only VITE_* values reach the bundle; IGDB secrets never do. */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? '';
export const SUPABASE_PUBLISHABLE_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';

/**
 * Demo mode: runs on local fixture data (public/demo-data.json) instead of Supabase.
 * On when Supabase isn't configured, or forced with VITE_DEMO=1 (`npm run dev:demo`).
 */
export const IS_DEMO = import.meta.env.VITE_DEMO === '1' || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY;

/** Web push application server key (public). Empty until `npm run vapid` has been run. */
export const VAPID_PUBLIC_KEY: string = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';

/** Stand-in user id for demo mode. */
export const DEMO_USER_ID = 'demo-user';
