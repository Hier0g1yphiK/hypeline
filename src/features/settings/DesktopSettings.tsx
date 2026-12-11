import { useEffect, useState } from 'react';
import { tauri } from '@/platform/index.ts';

/** Settings that only exist in the macOS app. Render only when isTauri(). */
export function DesktopSettings() {
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void tauri().then(async (t) => {
      setAutostart(await t.autostart.isEnabled().catch(() => false));
      setAllowed(await t.notificationsAllowed(false).catch(() => false));
    });
  }, []);

  const toggleAutostart = async (on: boolean) => {
    const t = await tauri();
    try {
      await t.autostart.set(on);
      setAutostart(await t.autostart.isEnabled());
    } catch (e) {
      setNote(`Couldn't change the login item: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const allow = async () => {
    const t = await tauri();
    const ok = await t.notificationsAllowed(true);
    setAllowed(ok);
    if (!ok) setNote('Notifications are off for Hypeline. Turn them on in System Settings → Notifications → Hypeline.');
  };

  const test = async () => {
    (await tauri()).notify('Hypeline notifications are on', "You'll hear a week before and on the day your tracked games come out.");
  };

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-surface/50 p-4">
      <label className="flex cursor-pointer items-center justify-between gap-4">
        <span>
          <span className="block text-sm">Open at login</span>
          <span className="block text-xs text-ink-faint">Starts quietly in the menu bar, so the countdown and reminders are always there.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          disabled={autostart === null}
          checked={!!autostart}
          onChange={(e) => void toggleAutostart(e.target.checked)}
          className="size-5 accent-[var(--color-accent)]"
        />
      </label>

      <div className="border-t border-line pt-4">
        <p className="text-sm font-medium">Reminders on this Mac</p>
        <p className="mt-0.5 text-xs text-ink-faint">
          The app sends them itself while it's running, using the times chosen under Notifications. Closing the window keeps
          Hypeline in the menu bar; quit with ⌘Q.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {allowed === null ? null : allowed ? (
            <>
              <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">Allowed</span>
              <button type="button" onClick={() => void test()} className="rounded-xl border border-line px-3 py-1.5 text-sm text-ink-muted hover:border-line-strong hover:text-ink">
                Send a test
              </button>
            </>
          ) : (
            <button type="button" onClick={() => void allow()} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white shadow-glow hover:bg-accent/90">
              Allow notifications
            </button>
          )}
        </div>
      </div>

      {note && <p role="status" className="text-sm text-amber-200">{note}</p>}
    </div>
  );
}
