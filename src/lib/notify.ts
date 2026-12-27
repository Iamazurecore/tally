import { summarise, totals } from './budget';
import { addDays, diffDays, fmtShort, periodMonth, periodOf, periodRange, relativeDue, shiftPeriod, todayISO, weekday } from './dates';
import { money } from './money';
import type { Bill, NotificationSettings, Snapshot } from './types';

export interface Notice {
  /** Unique per event. Stored once shown, so nothing is ever sent twice. */
  key: string;
  title: string;
  body: string;
  path: string;
}

const minutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

export function inQuietHours(n: NotificationSettings, now: Date) {
  if (!n.quiet || n.quietStart === n.quietEnd) return false;
  const t = now.getHours() * 60 + now.getMinutes();
  const a = minutes(n.quietStart);
  const b = minutes(n.quietEnd);
  return a < b ? t >= a && t < b : t >= a || t < b;
}

export const leadDays = (b: Bill, n: NotificationSettings) =>
  b.reminder === 'off' ? null : b.reminder === 'default' ? n.leadDays : b.reminder;

/** Everything that should be shown now. Pure, so the app and the service worker share it. */
export function dueNotices(data: Snapshot, sent: Set<string>, now: Date): Notice[] {
  const { settings, bills } = data;
  const n = settings.notifications;
  if (!n.enabled || inQuietHours(n, now)) return [];
  if (now.getHours() * 60 + now.getMinutes() < minutes(n.time)) return [];

  const today = todayISO(now);
  const cur = settings.currency;
  const amount = (v: number) => (n.showAmounts ? ` · ${money(v, cur)}` : '');
  const out: Notice[] = [];

  for (const b of bills) {
    const lead = leadDays(b, n);
    if (lead === null) continue;
    const days = diffDays(today, b.nextDue);
    const path = `/bills/${b.id}`;
    if (days > 0 && days <= lead && n.upcoming) {
      out.push({ key: `upcoming:${b.id}:${b.nextDue}`, title: `${b.name} is due ${days === 1 ? 'tomorrow' : `in ${days} days`}`, body: fmtShort(b.nextDue) + amount(b.amount), path });
    } else if (days === 0 && n.dueToday) {
      out.push({ key: `today:${b.id}:${b.nextDue}`, title: `${b.name} is due today`, body: `Mark it as paid once it's gone out${amount(b.amount)}`, path });
    } else if (days < 0 && n.overdue) {
      const repeat = n.overdueEvery === 'daily' ? `:${today}` : n.overdueEvery === 'weekly' ? `:w${Math.floor((-days - 1) / 7)}` : '';
      out.push({ key: `overdue:${b.id}:${b.nextDue}${repeat}`, title: `${b.name} is overdue`, body: `${relativeDue(b.nextDue, today)}${amount(b.amount)}`, path });
    }
  }

  // Summaries only cover periods that finished after notifications were turned on.
  const since = n.enabledOn ?? today;
  if (n.weekly) {
    const day = addDays(today, -((weekday(today) - n.weeklyDay + 7) % 7));
    const from = addDays(day, -7);
    const spent = totals(data.transactions.filter((t) => t.date >= from && t.date < day)).spent;
    if (day > since && spent > 0) {
      out.push({ key: `weekly:${day}`, title: 'Your week in spending', body: n.showAmounts ? `You spent ${money(spent, cur)} in the last 7 days.` : 'See what you spent in the last 7 days.', path: '/transactions' });
    }
  }
  if (n.monthly) {
    const period = periodOf(today, settings.startDay);
    const last = shiftPeriod(period, -1);
    const m = summarise(data, last);
    if (periodRange(period, settings.startDay).start > since && m.txs.length) {
      out.push({
        key: `monthly:${last}`, title: `${periodMonth(last)} is ready to review`,
        body: n.showAmounts ? `${money(m.income, cur)} in, ${money(m.spent, cur)} out.` : 'See how the month compared with your plan.',
        path: `/reports?m=${last}`,
      });
    }
  }
  return out.filter((x) => !sent.has(x.key));
}

export const billsNeedingAttention = (bills: Bill[], today: string) => bills.filter((b) => b.nextDue <= today).length;
