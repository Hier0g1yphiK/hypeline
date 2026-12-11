/**
 * Platform seam. Everything that differs between the browser/PWA and the Tauri
 * macOS app goes through here, so features never import Tauri APIs directly.
 * Phase 6 adds a Tauri implementation (native save dialog, notifications, tray).
 */

/** True inside the Tauri macOS app. */
export const isTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/**
 * Register the PWA service worker (offline shell, image cache, push).
 * Not in Tauri: the app ships its files locally and uses native notifications.
 */
export async function registerServiceWorker(): Promise<void> {
  if (isTauri() || !('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const { registerSW } = await import('virtual:pwa-register');
  registerSW({ immediate: true });
}

/** Lazily loaded Tauri implementations (kept out of the web bundle's critical path). */
export const tauri = () => import('./tauri.ts');

/**
 * Save a generated file. Browser: triggers a download. Mac app: native save panel.
 * Resolves false if the user cancelled.
 */
export async function saveFile(filename: string, content: string, mime: string): Promise<boolean> {
  if (isTauri()) return (await tauri()).saveFile(filename, content);
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Open an external URL (webcal:, https:) outside the app. */
export function openExternal(url: string): void {
  if (isTauri()) void tauri().then((t) => t.openExternal(url));
  else window.open(url, '_blank', 'noopener');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
