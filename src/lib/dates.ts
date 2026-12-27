import type { ISODate, PeriodKey } from './types';

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export const iso = (y: number, m: number, d: number): ISODate => `${y}-${pad(m)}-${pad(d)}`;
export const parts = (d: ISODate) => d.split('-').map(Number) as [number, number, number];
export const todayISO = (now = new Date()): ISODate =>
  iso(now.getFullYear(), now.getMonth() + 1, now.getDate());

/** Day arithmetic runs in UTC so clock changes can never add or drop a day. */
const toDay = (d: ISODate) => {
  const [y, m, day] = parts(d);
  return Math.round(Date.UTC(y, m - 1, day) / DAY);
};
const fromDay = (n: number): ISODate => new Date(n * DAY).toISOString().slice(0, 10);

export const addDays = (d: ISODate, n: number) => fromDay(toDay(d) + n);
export const diffDays = (a: ISODate, b: ISODate) => toDay(b) - toDay(a);
export const weekday = (d: ISODate) => new Date(toDay(d) * DAY).getUTCDay();
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function addMonths(d: ISODate, n: number, anchorDay = parts(d)[2]): ISODate {
  const [y, m] = parts(d);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return iso(ny, nm, Math.min(anchorDay, daysInMonth(ny, nm)));
}

export const isISODate = (s: unknown): s is ISODate => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = parts(s);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
};

/* ---------- financial months ---------- */

export function periodOf(d: ISODate, startDay: number): PeriodKey {
  const [y, m, day] = parts(d);
  return day >= startDay ? `${y}-${pad(m)}` : shiftPeriod(`${y}-${pad(m)}`, -1);
}

export function shiftPeriod(p: PeriodKey, n: number): PeriodKey {
  const [y, m] = p.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

export function periodRange(p: PeriodKey, startDay: number): { start: ISODate; end: ISODate } {
  const start = `${p}-${pad(startDay)}`;
  return { start, end: addDays(`${shiftPeriod(p, 1)}-${pad(startDay)}`, -1) };
}

/* ---------- formatting ---------- */

const formatters = new Map<string, Intl.DateTimeFormat>();
function format(d: ISODate, key: string, opts: Intl.DateTimeFormatOptions) {
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' })));
  return f.format(toDay(d) * DAY);
}

export const fmtShort = (d: ISODate) => format(d, 'short', { day: 'numeric', month: 'short' });
export const fmtFull = (d: ISODate) =>
  format(d, 'full', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtWeekday = (d: ISODate) =>
  format(d, 'wd', { weekday: 'short', day: 'numeric', month: 'short' });

export function fmtDay(d: ISODate, today = todayISO()) {
  const diff = diffDays(d, today);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff === -1) return 'Tomorrow';
  return parts(d)[0] === parts(today)[0] ? fmtWeekday(d) : fmtFull(d);
}

export function periodLabel(p: PeriodKey, startDay: number) {
  if (startDay === 1) return format(`${p}-01`, 'my', { month: 'long', year: 'numeric' });
  const { start, end } = periodRange(p, startDay);
  return `${fmtShort(start)} – ${fmtFull(end)}`;
}
export const periodShort = (p: PeriodKey) => format(`${p}-01`, 'm', { month: 'short' });
export const periodMonth = (p: PeriodKey) => format(`${p}-01`, 'mo', { month: 'long' });

export function relativeDue(due: ISODate, today = todayISO()) {
  const n = diffDays(today, due);
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  if (n < 0) return `${-n} ${n === -1 ? 'day' : 'days'} overdue`;
  return `In ${n} days`;
}
