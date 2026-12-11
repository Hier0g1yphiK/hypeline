/**
 * Web push on this device (browser / installed PWA). The Tauri app uses native
 * notifications instead (phase 6), so it reports 'tauri' here.
 */
import { isTauri } from './index.ts';

export type PushSupport =
  | 'supported'
  | 'unsupported' // browser has no Push API
  | 'ios-install' // iOS Safari: push only works once added to the Home Screen
  | 'dev-server' // the service worker only runs in a production build
  | 'tauri';

export interface DevicePushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export function pushSupport(): PushSupport {
  if (isTauri()) return 'tauri';
  if (import.meta.env.DEV) return 'dev-server';
  const api = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!api) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  return 'supported';
}

export const notificationPermission = (): NotificationPermission | 'unsupported' =>
  'Notification' in window ? Notification.permission : 'unsupported';

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function toDevice(sub: PushSubscription): DevicePushSubscription {
  const j = sub.toJSON();
  return { endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' };
}

export async function currentPushSubscription(): Promise<DevicePushSubscription | null> {
  if (pushSupport() !== 'supported') return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? toDevice(sub) : null;
}

/** Ask permission (must be called from a click) and subscribe this device. */
export async function subscribePush(vapidPublicKey: string): Promise<DevicePushSubscription> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error(permission === 'denied' ? 'denied' : 'dismissed');
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  // A subscription made with a different (old) VAPID key can't receive our pushes: replace it.
  if (existing) {
    const current = existing.options.applicationServerKey;
    const same = current && new Uint8Array(current).join() === keyBytes(vapidPublicKey).join();
    if (same) return toDevice(existing);
    await existing.unsubscribe();
  }
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidPublicKey) });
  return toDevice(sub);
}

/** Unsubscribe this device. Returns the endpoint that was removed, if any. */
export async function unsubscribePush(): Promise<string | null> {
  if (!('serviceWorker' in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  await sub.unsubscribe();
  return sub.endpoint;
}
