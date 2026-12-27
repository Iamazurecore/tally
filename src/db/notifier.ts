import { billsNeedingAttention, dueNotices } from '../lib/notify';
import { todayISO } from '../lib/dates';
import { db, loadSnapshot } from './db';

/**
 * Shows whatever is due. Runs in the page and in the service worker. Each notice is claimed in
 * the database first, so two running at once can't both show it.
 */
export async function runNotifier(reg: ServiceWorkerRegistration, now = new Date()): Promise<number> {
  const data = await loadSnapshot();
  if (!data.settings.notifications.enabled) return 0;
  const sent = new Set((await db.sent.toCollection().primaryKeys()) as string[]);
  let shown = 0;
  for (const n of dueNotices(data, sent, now)) {
    try {
      await db.sent.add({ key: n.key, at: now.getTime() });
    } catch {
      continue;
    }
    try {
      await reg.showNotification(n.title, {
        body: n.body, tag: n.key, data: { path: n.path },
        icon: new URL('icons/icon-192.png', reg.scope).href, badge: new URL('icons/badge-96.png', reg.scope).href,
      });
      shown++;
    } catch (e) {
      await db.sent.delete(n.key);
      throw e;
    }
  }
  await db.sent.where('at').below(now.getTime() - 400 * 86_400_000).delete();
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  const count = billsNeedingAttention(data.bills, todayISO(now));
  await (count ? nav.setAppBadge?.(count) : nav.clearAppBadge?.())?.catch(() => {});
  return shown;
}
