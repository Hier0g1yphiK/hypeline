import { useEffect, useState } from 'react';
import { source, useUpdateProfile } from '@/data/hooks.ts';
import type { Profile } from '@/data/types.ts';
import { IS_DEMO, VAPID_PUBLIC_KEY } from '@/lib/env.ts';
import {
  currentPushSubscription,
  notificationPermission,
  pushSupport,
  subscribePush,
  unsubscribePush,
  type DevicePushSubscription,
} from '@/platform/push.ts';

const SUPPORT_NOTE: Record<string, string> = {
  unsupported: "This browser can't receive push notifications.",
  'ios-install': 'On iPhone and iPad, add Hypeline to your Home Screen first (Share → Add to Home Screen), then open it from there to turn on notifications.',
  'dev-server': 'Push needs the service worker, which only runs in a production build: npm run build && npm run preview.',
  tauri: 'This Mac gets native reminders from the app itself. See Mac app below.',
};

export function NotificationSettings({ userId, profile }: { userId: string; profile: Profile }) {
  const update = useUpdateProfile(userId);
  const support = pushSupport();
  const [device, setDevice] = useState<DevicePushSubscription | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const permission = notificationPermission();

  useEffect(() => {
    void currentPushSubscription().then(setDevice, () => setDevice(null));
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setNote({
        tone: 'warn',
        text:
          msg === 'denied'
            ? 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.'
            : msg === 'dismissed'
              ? 'No permission given, so nothing changed.'
              : msg,
      });
    } finally {
      setBusy(false);
    }
  };

  const enable = () =>
    run(async () => {
      const sub = await subscribePush(VAPID_PUBLIC_KEY);
      await source.savePushSubscription(userId, sub, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
      setDevice(sub);
      setNote({ tone: 'ok', text: 'Notifications are on for this device.' });
    });

  const disable = () =>
    run(async () => {
      const endpoint = await unsubscribePush();
      if (endpoint) await source.deletePushSubscription(endpoint);
      setDevice(null);
      setNote({ tone: 'ok', text: 'Notifications are off for this device.' });
    });

  const test = () =>
    run(async () => {
      const r = await source.sendTestPush();
      setNote({ tone: 'ok', text: `Test sent to ${r.ok} of ${r.devices} device${r.devices === 1 ? '' : 's'}. It can take a few seconds to arrive.` });
    });

  const canPush = !IS_DEMO && support === 'supported' && !!VAPID_PUBLIC_KEY;

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-surface/50 p-4">
      <div className="space-y-3">
        <Toggle
          label="A week before"
          hint="Heads-up when a tracked game is 1–7 days out."
          checked={profile.notify_week_before}
          onChange={(v) => update.mutate({ notify_week_before: v })}
        />
        <Toggle
          label="On release day"
          hint="The morning it comes out."
          checked={profile.notify_day_of}
          onChange={(v) => update.mutate({ notify_day_of: v })}
        />
        <p className="text-xs text-ink-faint">
          Exact release dates only. Sent around 9:00 your time{profile.timezone !== 'UTC' ? ` (${profile.timezone})` : ''}.
        </p>
      </div>

      <div className="border-t border-line pt-4">
        <p className="text-sm font-medium">This device</p>
        {IS_DEMO ? (
          <p className="mt-1 text-sm text-ink-muted">Notifications need the Supabase backend, so they're off in demo mode.</p>
        ) : support !== 'supported' ? (
          <p className="mt-1 text-sm text-ink-muted">{SUPPORT_NOTE[support]}</p>
        ) : !VAPID_PUBLIC_KEY ? (
          <p className="mt-1 text-sm text-ink-muted">
            Push isn't configured: run <code className="font-mono text-xs">npm run vapid</code> and rebuild (see README).
          </p>
        ) : device === undefined ? (
          <p className="mt-1 text-sm text-ink-faint">Checking…</p>
        ) : device ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">On</span>
            <button type="button" disabled={busy} onClick={test} className="rounded-xl border border-line px-3 py-1.5 text-sm text-ink-muted hover:border-line-strong hover:text-ink disabled:opacity-50">
              Send a test
            </button>
            <button type="button" disabled={busy} onClick={disable} className="rounded-xl px-3 py-1.5 text-sm text-ink-faint hover:text-ember disabled:opacity-50">
              Turn off
            </button>
          </div>
        ) : permission === 'denied' ? (
          <p className="mt-1 text-sm text-ink-muted">Notifications are blocked for this site. Allow them in your browser's site settings, then reload.</p>
        ) : (
          <button
            type="button"
            disabled={busy || !canPush}
            onClick={enable}
            className="mt-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white shadow-glow hover:bg-accent/90 disabled:opacity-60"
          >
            Turn on notifications
          </button>
        )}
      </div>

      {note && (
        <p role="status" className={`text-sm ${note.tone === 'ok' ? 'text-cyan' : 'text-amber-200'}`}>
          {note.text}
        </p>
      )}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-sm">{label}</span>
        <span className="block text-xs text-ink-faint">{hint}</span>
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span className="h-6 w-11 rounded-full bg-surface-2 ring-1 ring-line transition-colors peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent-soft" />
        <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-ink shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}
