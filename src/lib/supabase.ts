import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { IS_DEMO, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './env.ts';

/**
 * The single Supabase client. `null` in demo mode.
 * PKCE flow: the magic link returns `?code=…` to /auth/callback, and the client
 * exchanges it automatically (detectSessionInUrl). The Tauri deep link (phase 6)
 * feeds the same code in.
 */
export const supabase: SupabaseClient | null = IS_DEMO
  ? null
  : createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
