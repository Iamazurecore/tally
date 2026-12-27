import { addDays, addMonths, diffDays } from './dates';
import type { Bill, BillPayment, Frequency, ISODate, IntervalUnit, Minor, Transaction } from './types';

export const FREQUENCIES: { id: Frequency; label: string; every: number; unit: IntervalUnit }[] = [
  { id: 'weekly', label: 'Weekly', every: 1, unit: 'week' },
  { id: 'monthly', label: 'Monthly', every: 1, unit: 'month' },
  { id: 'quarterly', label: 'Every 3 months', every: 3, unit: 'month' },
  { id: 'biannual', label: 'Every 6 months', every: 6, unit: 'month' },
  { id: 'yearly', label: 'Yearly', every: 1, unit: 'year' },
  { id: 'custom', label: 'Custom', every: 1, unit: 'month' },
];

type Cadence = Pick<Bill, 'frequency' | 'every' | 'unit'>;

export function interval(b: Cadence): { every: number; unit: IntervalUnit } {
  if (b.frequency === 'custom') return { every: Math.max(1, Math.round(b.every)), unit: b.unit };
  return FREQUENCIES.find((f) => f.id === b.frequency)!;
}

export function frequencyLabel(b: Cadence) {
  if (b.frequency !== 'custom') return FREQUENCIES.find((f) => f.id === b.frequency)!.label;
  const { every, unit } = interval(b);
  return every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;
}

export function nextOccurrence(b: Cadence & Pick<Bill, 'anchorDay'>, from: ISODate): ISODate {
  const { every, unit } = interval(b);
  if (unit === 'day') return addDays(from, every);
  if (unit === 'week') return addDays(from, every * 7);
  return addMonths(from, unit === 'year' ? every * 12 : every, b.anchorDay);
}

/** Due dates still to come (including any overdue one) that fall inside the range. */
export function occurrences(b: Bill, start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = b.nextDue, i = 0; d <= end && i < 1000; d = nextOccurrence(b, d), i++) if (d >= start) out.push(d);
  return out;
}

/** What the bill costs per month on average: 52 weeks or 365 days spread over 12 months. */
export function monthlyEquivalent(b: Cadence & Pick<Bill, 'amount'>): Minor {
  const { every, unit } = interval(b);
  const perMonth = { day: 365 / 12, week: 52 / 12, month: 1, year: 1 / 12 }[unit] / every;
  return Math.round(b.amount * perMonth);
}

export type BillStatus = 'overdue' | 'today' | 'soon' | 'later';
export function billStatus(b: Pick<Bill, 'nextDue'>, today: ISODate): BillStatus {
  const n = diffDays(today, b.nextDue);
  return n < 0 ? 'overdue' : n === 0 ? 'today' : n <= 7 ? 'soon' : 'later';
}

const same = (a: string, b: string) => {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  return x === y || (x.length > 2 && y.includes(x)) || (y.length > 2 && x.includes(y));
};

/** An expense the person already typed in for this bill, so paying it doesn't count the money twice. */
export const alreadyRecorded = (b: Bill, txs: Transaction[], payments: BillPayment[], today: ISODate) => {
  const linked = new Set(payments.map((p) => p.txId));
  return txs.find((t) => t.type === 'expense' && t.amount === b.amount && same(t.title, b.name) && !linked.has(t.id)
    && (Math.abs(diffDays(t.date, today)) <= 7 || Math.abs(diffDays(t.date, b.nextDue)) <= 7));
};
