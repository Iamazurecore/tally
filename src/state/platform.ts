import { useEffect, useSyncExternalStore } from 'react';
import { saveNotifications } from '../db/actions';
import { runNotifier } from '../db/notifier';
import { todayISO } from '../lib/dates';

/** True for the build that runs inside a sandboxed page, where installing and notifying are impossible. */
export const IS_PREVIEW = import.meta.env.MODE === 'preview-page';

export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/* ---------- install ---------- */

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };

export function listenForInstall() {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e as InstallEvent; emit(); });
  addEventListener('appinstalled', () => { installEvent = null; emit(); });
}

export type InstallMode = 'installed' | 'prompt' | 'ios' | 'manual' | 'none';
const installMode = (): InstallMode =>
  IS_PREVIEW ? 'none' : isStandalone() ? 'installed' : installEvent ? 'prompt' : isIOS() ? 'ios' : 'manual';
export const useInstallMode = () => useSyncExternalStore(subscribe, installMode);
export async function promptInstall() {
  const e = installEvent;
  if (!e) return;
  installEvent = null;
  await e.prompt();
  await e.userChoice;
  emit();
}

/* ---------- notifications ---------- */

export type NotifyStatus = 'unsupported' | 'needs-install' | 'default' | 'granted' | 'denied';
export function notifyStatus(): NotifyStatus {
  if (IS_PREVIEW) return 'unsupported';
  // iOS only exposes notifications to apps opened from the Home Screen.
  if (isIOS() && !isStandalone()) return 'needs-install';
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  return Notification.permission;
}
export const useNotifyStatus = () => useSyncExternalStore(subscribe, notifyStatus);

type SyncRegistration = ServiceWorkerRegistration & {
  periodicSync?: { register: (tag: string, o: { minInterval: number }) => Promise<void>; unregister: (tag: string) => Promise<void>; getTags: () => Promise<string[]> };
};
const TAG = 'tally-reminders';
const registration = () => navigator.serviceWorker?.getRegistration() as Promise<SyncRegistration | undefined> | undefined;

/** Must be called straight from a tap, or iOS refuses to ask. */
export async function enableNotifications(): Promise<NotifyStatus> {
  if (notifyStatus() === 'default') await Notification.requestPermission();
  emit();
  const status = notifyStatus();
  if (status === 'granted') {
    await saveNotifications({ enabled: true, enabledOn: todayISO() });
    try {
      await (await registration())?.periodicSync?.register(TAG, { minInterval: 12 * 3_600_000 });
    } catch { /* The browser grants this only to installed apps that are used often. */ }
    await checkNow();
  }
  return status;
}

export async function disableNotifications() {
  await saveNotifications({ enabled: false });
  const reg = await registration();
  await reg?.periodicSync?.unregister(TAG).catch(() => {});
  await (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => {});
}

export async function backgroundChecksActive() {
  try {
    return (await (await registration())?.periodicSync?.getTags())?.includes(TAG) ?? false;
  } catch {
    return false;
  }
}

export async function sendTest() {
  const reg = await registration();
  if (!reg || notifyStatus() !== 'granted') throw new Error("Notifications aren't available yet. Reload the app and try again.");
  await reg.showNotification('Notifications are working', {
    body: 'This is how Tally will remind you.', tag: 'test', data: { path: '/settings/notifications' },
    icon: new URL('icons/icon-192.png', reg.scope).href, badge: new URL('icons/badge-96.png', reg.scope).href,
  });
}

export async function checkNow() {
  if (notifyStatus() !== 'granted') return;
  const reg = await registration();
  if (reg?.active) await runNotifier(reg).catch((e) => console.warn('Reminder check failed', e));
}

/** Checks for due reminders on open, on return to the app, and every minute while it is visible. */
export function useNotifier(onOpen: (path: string) => void) {
  useEffect(() => {
    const check = () => { emit(); if (document.visibilityState === 'visible') void checkNow(); };
    check();
    void navigator.serviceWorker?.ready.then(check);
    const timer = setInterval(check, 60_000);
    const message = (e: MessageEvent) => { if (e.data?.type === 'OPEN') onOpen(String(e.data.path)); };
    document.addEventListener('visibilitychange', check);
    navigator.serviceWorker?.addEventListener('message', message);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      navigator.serviceWorker?.removeEventListener('message', message);
    };
  }, [onOpen]);
}

/* ---------- files ---------- */

/** Returns false when the person closed the share sheet. */
export async function saveFile(name: string, type: string, content: string): Promise<boolean> {
  if (IS_PREVIEW) throw new Error('Files can only be saved from the installed app.');
  const file = new File([content], name, { type });
  // Home Screen apps on iOS handle the share sheet far better than a download link.
  if (isIOS() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return true;
}
