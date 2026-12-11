import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { DEMO_USER_ID, IS_DEMO } from '@/lib/env.ts';
import { supabase } from '@/lib/supabase.ts';
import { createDemoSource } from './demoSource.ts';
import { clearCache } from './queryClient.ts';
import { unsubscribePush } from '@/platform/push.ts';
import type { DataSource } from './source.ts';
import { createSupabaseSource } from './supabaseSource.ts';
import type { OverrideAction, Overrides, Profile, ProfilePatch, Tracked } from './types.ts';

export const source: DataSource = supabase ? createSupabaseSource(supabase) : createDemoSource();

// ── Session ────────────────────────────────────────────────────────────────

export type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; userId: string; email: string | null };

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(() =>
    IS_DEMO ? { status: 'signed-in', userId: DEMO_USER_ID, email: null } : { status: 'loading' },
  );

  useEffect(() => {
    if (!supabase) return;
    const apply = (s: Session | null) =>
      setState(s ? { status: 'signed-in', userId: s.user.id, email: s.user.email ?? null } : { status: 'signed-out' });
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => apply(s));
    return () => data.subscription.unsubscribe();
  }, []);

  return state;
}

export async function signOut() {
  // This device shouldn't keep getting the signed-out user's reminders.
  try {
    const endpoint = await unsubscribePush();
    if (endpoint) await source.deletePushSubscription(endpoint);
  } catch {
    /* best effort; the server also drops dead subscriptions */
  }
  await supabase?.auth.signOut();
  clearCache(); // cached queries hold this user's tracked games and settings
}

// ── Queries ────────────────────────────────────────────────────────────────

const HOUR = 60 * 60 * 1000;

export const useCatalogue = () =>
  useQuery({ queryKey: ['catalogue'], queryFn: () => source.getCatalogue(), staleTime: 12 * HOUR });

/** Synced once a day, so an hour of staleness is plenty. */
export const useGames = () => useQuery({ queryKey: ['games'], queryFn: () => source.getGames(), staleTime: HOUR });

export const useProfile = (userId: string) =>
  useQuery({ queryKey: ['profile', userId], queryFn: () => source.getProfile(userId) });

export const useOverrides = (userId: string) =>
  useQuery({ queryKey: ['overrides', userId], queryFn: () => source.getOverrides(userId) });

export function useUpdateProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: ProfilePatch) => source.updateProfile(userId, patch),
    // Optimistic: the slider and chips feel instant.
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ['profile', userId] });
      const prev = qc.getQueryData<Profile>(['profile', userId]);
      if (prev) qc.setQueryData<Profile>(['profile', userId], { ...prev, ...patch });
      return { prev };
    },
    onError: (_e, _p, ctx) => ctx?.prev && qc.setQueryData(['profile', userId], ctx.prev),
    onSuccess: (p) => qc.setQueryData(['profile', userId], p),
  });
}

export function useSetOverride(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, action }: { gameId: number; action: OverrideAction | null }) =>
      source.setOverride(userId, gameId, action),
    onMutate: ({ gameId, action }) => {
      const prev = qc.getQueryData<Overrides>(['overrides', userId]);
      const next = new Map(prev);
      if (action === null) next.delete(gameId);
      else next.set(gameId, action);
      qc.setQueryData(['overrides', userId], next);
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['overrides', userId], ctx.prev),
  });
}

// ── Tracking ───────────────────────────────────────────────────────────────

export const useTracked = (userId: string) =>
  useQuery({ queryKey: ['tracked', userId], queryFn: () => source.getTracked(userId) });

export function useSetTracked(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, tracked }: { gameId: number; tracked: boolean }) => source.setTracked(userId, gameId, tracked),
    onMutate: ({ gameId, tracked }) => {
      const prev = qc.getQueryData<Tracked>(['tracked', userId]);
      const next = new Map(prev);
      if (tracked) next.set(gameId, next.get(gameId) ?? new Date().toISOString());
      else next.delete(gameId);
      qc.setQueryData(['tracked', userId], next);
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['tracked', userId], ctx.prev),
    // Tracked set changed → the tray/notifications (later phases) and the change feed refetch.
    onSettled: () => qc.invalidateQueries({ queryKey: ['dateChanges', userId] }),
  });
}

/** Games by id, regardless of sync window (released tracked games, deep links). */
export const useGamesByIds = (ids: number[]) =>
  useQuery({
    queryKey: ['gamesByIds', [...ids].sort((a, b) => a - b).join(',')],
    queryFn: () => source.getGamesByIds(ids),
    enabled: ids.length > 0,
    staleTime: HOUR,
  });

/** How far back the "Recently delayed / changed" feed looks. */
export const CHANGE_FEED_DAYS = 60;

export function useDateChanges(userId: string, gameIds: number[]) {
  const since = new Date(Date.now() - CHANGE_FEED_DAYS * 86_400_000).toISOString().slice(0, 10);
  return useQuery({
    queryKey: ['dateChanges', userId, [...gameIds].sort((a, b) => a - b).join(','), since],
    queryFn: () => source.getDateChanges(gameIds, since),
    enabled: gameIds.length > 0,
    staleTime: HOUR,
  });
}
