/**
 * Tauri (macOS app) implementations. Only ever loaded through dynamic import() when
 * isTauri() is true, so the web/PWA bundle never runs any of this.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { disable as disableAutostart, enable as enableAutostart, isEnabled as autostartEnabled } from '@tauri-apps/plugin-autostart';
import { getCurrent as getCurrentDeepLinks, onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { openUrl } from '@tauri-apps/plugin-opener';

// ── Files & links ──────────────────────────────────────────────────────────

/** Native save panel (a webview "download" goes nowhere on macOS). Returns false if cancelled. */
export async function saveFile(filename: string, content: string): Promise<boolean> {
  const ext = filename.split('.').pop() ?? '';
  const path = await save({ defaultPath: filename, filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
  if (!path) return false;
  await writeTextFile(path, content);
  return true;
}

export const openExternal = (url: string) => openUrl(url);

/**
 * The webview can't open new windows or webcal: links. Route external links
 * (target=_blank, other origins, non-http schemes) to the default browser / app.
 */
export function interceptExternalLinks(): () => void {
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0) return;
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a) return;
    const url = new URL(a.href, location.href);
    const external = url.origin !== location.origin || a.target === '_blank';
    if (!external) return;
    e.preventDefault();
    void openUrl(url.href);
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}

// ── Native shell events ────────────────────────────────────────────────────

/** Menu/tray items ask the app to route somewhere ("/game/123", "/settings"). */
export const onNavigate = (cb: (path: string) => void): Promise<UnlistenFn> => listen<string>('navigate', (e) => cb(e.payload));

/** hypeline:// links: the ones that launched the app, then any later ones. */
export async function onDeepLink(cb: (url: string) => void): Promise<UnlistenFn> {
  const initial = await getCurrentDeepLinks().catch(() => null);
  for (const u of initial ?? []) cb(u);
  return onOpenUrl((urls) => urls.forEach(cb));
}

export interface TrayPayload {
  title: string;
  tooltip: string;
  releases: { id: number; label: string }[];
}
export const updateTray = (t: TrayPayload) => invoke('update_tray', { title: t.title, tooltip: t.tooltip, releases: t.releases });

// ── Notifications ──────────────────────────────────────────────────────────

export async function notificationsAllowed(ask = false): Promise<boolean> {
  if (await isPermissionGranted()) return true;
  if (!ask) return false;
  return (await requestPermission()) === 'granted';
}

export function notify(title: string, body: string) {
  sendNotification({ title, body });
}

// ── Launch at login ────────────────────────────────────────────────────────

export const autostart = {
  isEnabled: () => autostartEnabled(),
  set: (on: boolean) => (on ? enableAutostart() : disableAutostart()),
};
