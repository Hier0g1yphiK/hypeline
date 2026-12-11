/**
 * Platform seam. Everything that differs between the browser/PWA and the Tauri
 * macOS app goes through here, so features never import Tauri APIs directly.
 * Phase 6 adds a Tauri implementation (native save dialog, notifications, tray).
 */

/** Save a generated file. Browser: triggers a download. */
export async function saveFile(filename: string, content: string, mime: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Open an external URL (webcal:, https:) outside the app. */
export function openExternal(url: string): void {
  window.open(url, '_blank', 'noopener');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
