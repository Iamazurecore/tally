/// <reference lib="webworker" />
import { createHandlerBoundToURL, cleanupOutdatedCaches, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { runNotifier } from './db/notifier';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | PrecacheEntry)[] };

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

// A new version waits until the person accepts it, so nobody loses a half-typed entry.
self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Chrome and Edge wake an installed app now and then. Nothing else can run while the app is closed.
self.addEventListener('periodicsync', ((e: ExtendableEvent & { tag: string }) => {
  if (e.tag === 'tally-reminders') e.waitUntil(runNotifier(self.registration));
}) as EventListener);

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const scope = self.registration.scope;
  const path = String(e.notification.data?.path ?? '/');
  const target = `${scope}#${path.startsWith('/') ? path : '/'}`;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => c.url.startsWith(scope));
    if (open) {
      try {
        await open.focus();
        open.postMessage({ type: 'OPEN', path });
        return;
      } catch { /* The window closed in between, so open a new one. */ }
    }
    await self.clients.openWindow(target);
  })());
});
