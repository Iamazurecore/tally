import { describe, expect, it } from 'vitest';
import { summarise, viewCustomBudget } from '../src/lib/budget';
import { billStatus, monthlyEquivalent, nextOccurrence, occurrences } from '../src/lib/bills';
import { addMonths, periodOf, periodRange, shiftPeriod } from '../src/lib/dates';
import { DEFAULT_CATEGORIES, mergeSettings } from '../src/lib/defaults';
import { money, parseAmount } from '../src/lib/money';
import { buildReport, cumulative, goalPace, monthSeries } from '../src/lib/reports';
import { dueNotices, inQuietHours } from '../src/lib/notify';
import { billsToICS, recurrence } from '../src/lib/calendar';
import { fromCSV, fromJSON, toCSV, toJSON } from '../src/lib/backup';
import type { Bill, Settings, Snapshot, Transaction } from '../src/lib/types';

let n = 0;
const tx = (type: 'income' | 'expense', amount: number, date: string, categoryId: string, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `t${++n}`, type, amount, title: categoryId, categoryId, date, notes: '', createdAt: n, ...extra });
const bill = (x: Partial<Bill> = {}): Bill => ({
  id: 'b1', name: 'Spotify', amount: 1199, categoryId: 'subscriptions', frequency: 'monthly', every: 1, unit: 'month',
  nextDue: '2026-12-20', anchorDay: 20, reminder: 'default', notes: '', createdAt: 0, ...x,
});
const snap = (x: Partial<Snapshot> = {}, s: Partial<Settings> = {}): Snapshot => ({
  categories: DEFAULT_CATEGORIES, transactions: [], budgets: [], bills: [], payments: [], goals: [], contributions: [], settings: mergeSettings(s), ...x,
});
const month = (period: string, allocations: [string, number][], carryover: 'none' | 'unspent' | 'both' = 'none') =>
  ({ id: `m:${period}`, kind: 'month' as const, period, carryover, allocations: allocations.map(([categoryId, amount]) => ({ categoryId, amount })) });

describe('money', () => {
  it('parses what people type', () => {
    expect(['450', '12.5', '1,234.56', '12,50', '£9.99', '1.234,50', '.5'].map(parseAmount)).toEqual([45000, 1250, 123456, 1250, 999, 123450, 50]);
    expect(['', 'abc', '1.234', '1.2.3', '99999999999999'].map(parseAmount)).toEqual([null, null, null, null, null]);
  });
  it('formats', () => {
    expect(money(123456, 'GBP')).toBe('£1,234.56');
    expect(money(-500, 'GBP')).toBe('−£5.00');
    expect(money(45000, 'GBP', { whole: true })).toBe('£450');
    expect(money(45050, 'GBP', { whole: true })).toBe('£450.50');
  });
});

describe('dates', () => {
  it('clamps month ends and returns to the anchor', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-02-28', 1, 31)).toBe('2026-03-31');
    expect(addMonths('2027-02-28', 12, 29)).toBe('2028-02-29');
  });
  it('handles a financial month starting on the 25th', () => {
    expect(periodOf('2026-12-24', 25)).toBe('2026-11');
    expect(periodOf('2027-01-10', 25)).toBe('2026-12');
    expect(periodRange('2026-12', 25)).toEqual({ start: '2026-12-25', end: '2027-01-24' });
    expect(shiftPeriod('2026-01', -1)).toBe('2025-12');
  });
});

describe('income, expenses and budget', () => {
  const income = [tx('income', 45000, '2026-12-01', 'inc-salary'), tx('income', 12000, '2026-12-05', 'inc-freelance'), tx('income', 5000, '2026-12-09', 'inc-other')];
  it('adds the example income to 620', () => expect(summarise(snap({ transactions: income }), '2026-12').income).toBe(62000));
  it('counts income towards the chosen month', () => {
    const d = snap({ transactions: [tx('income', 45000, '2026-11-28', 'inc-salary', { period: '2026-12' })] });
    expect(summarise(d, '2026-12').income).toBe(45000);
    expect(summarise(d, '2026-11').income).toBe(0);
  });
  it('matches the example plan of 450', () => {
    const d = snap({
      transactions: [income[0], tx('expense', 15000, '2026-12-02', 'housing'), tx('expense', 11000, '2026-12-03', 'food'), tx('expense', 1000, '2026-12-04', 'health')],
      budgets: [month('2026-12', [['housing', 15000], ['transport', 6000], ['food', 10000], ['subscriptions', 2500], ['personal', 5000], ['savings', 6500]])],
    });
    const s = summarise(d, '2026-12');
    expect(s.budget).toMatchObject({ allocated: 45000, unallocated: 0, allocatedShare: 1 });
    expect(s.available).toBe(18000);
    expect(s.stillPlanned).toBe(20000);
    expect(s.afterPlans).toBe(-2000);
    const food = s.budget.lines.find((l) => l.categoryId === 'food')!;
    expect(food).toMatchObject({ remaining: -1000, state: 'over' });
    expect(s.budget.unplanned).toEqual([{ categoryId: 'health', spent: 1000 }]);
  });
  it('warns near the limit but never for savings', () => {
    const d = snap({ transactions: [tx('expense', 8000, '2026-12-02', 'food'), tx('expense', 9000, '2026-12-02', 'savings')], budgets: [month('2026-12', [['food', 10000], ['savings', 5000]])] });
    expect(summarise(d, '2026-12').budget.lines.map((l) => l.state)).toEqual(['near', 'ok']);
  });
  it('carries over through a chain of months', () => {
    const make = (mode: 'none' | 'unspent' | 'both') => snap({
      transactions: [tx('expense', 6000, '2026-10-02', 'food'), tx('expense', 13000, '2026-11-02', 'food')],
      budgets: [month('2026-10', [['food', 10000]]), month('2026-11', [['food', 10000]], mode), month('2026-12', [['food', 10000]], mode)],
    });
    const carry = (m: 'none' | 'unspent' | 'both') => summarise(make(m), '2026-12').budget.lines[0].carry;
    expect(carry('none')).toBe(0);
    expect(carry('unspent')).toBe(1000);
    const over = make('both');
    over.transactions[1].amount = 16000;
    expect(summarise(over, '2026-12').budget.lines[0].carry).toBe(-2000);
  });
  it('rolls the balance only when asked', () => {
    const t = [tx('income', 10000, '2026-11-01', 'inc-salary'), tx('expense', 4000, '2026-11-02', 'food')];
    expect(summarise(snap({ transactions: t }), '2026-12').available).toBe(0);
    expect(summarise(snap({ transactions: t }, { rollBalance: true }), '2026-12').available).toBe(6000);
  });
  it('does not subtract carried money the balance never had', () => {
    const d = snap({
      transactions: [tx('income', 10000, '2026-12-01', 'inc-salary')],
      budgets: [month('2026-11', [['food', 5000]]), month('2026-12', [['food', 10000]], 'unspent')],
    });
    expect(summarise(d, '2026-12')).toMatchObject({ stillPlanned: 10000, afterPlans: 0 });
  });
  it('supports custom periods', () => {
    const d = snap({ transactions: [tx('expense', 3000, '2027-01-12', 'food'), tx('expense', 9900, '2027-01-21', 'food')] });
    const v = viewCustomBudget(d, { id: 'c', kind: 'custom', name: 'Trip', start: '2027-01-10', end: '2027-01-20', pot: 20000, carryover: 'none', allocations: [{ categoryId: 'food', amount: 8000 }] });
    expect(v).toMatchObject({ unallocated: 12000, spentPlanned: 3000 });
  });
});

describe('bills', () => {
  it('advances every frequency', () => {
    const next = (x: Partial<Bill>, d: string) => nextOccurrence(bill(x), d);
    expect(next({ frequency: 'weekly' }, '2026-12-28')).toBe('2027-01-04');
    expect(next({ frequency: 'quarterly', anchorDay: 30 }, '2026-11-30')).toBe('2027-02-28');
    expect(next({ frequency: 'biannual' }, '2026-12-20')).toBe('2027-06-20');
    expect(next({ frequency: 'yearly' }, '2026-12-20')).toBe('2027-12-20');
    expect(next({ frequency: 'custom', every: 10, unit: 'day' }, '2026-12-25')).toBe('2027-01-04');
    expect(next({ frequency: 'custom', every: 2, unit: 'week' }, '2026-12-25')).toBe('2027-01-08');
  });
  it('works out the monthly equivalent', () => {
    expect(monthlyEquivalent(bill({ amount: 1200, frequency: 'weekly' }))).toBe(5200);
    expect(monthlyEquivalent(bill({ amount: 9000, frequency: 'quarterly' }))).toBe(3000);
    expect(monthlyEquivalent(bill({ amount: 12000, frequency: 'yearly' }))).toBe(1000);
  });
  it('lists dates in a range and reports status', () => {
    expect(occurrences(bill({ frequency: 'weekly', nextDue: '2026-12-10' }), '2026-12-01', '2026-12-31')).toEqual(['2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
    expect(['2026-12-26', '2026-12-27', '2027-01-03', '2027-01-04'].map((nextDue) => billStatus({ nextDue }, '2026-12-27'))).toEqual(['overdue', 'today', 'soon', 'later']);
  });
});

describe('reports', () => {
  const d = snap({ transactions: [
    tx('income', 45000, '2026-11-01', 'inc-salary'), tx('expense', 10000, '2026-11-05', 'food'), tx('expense', 20000, '2026-11-25', 'housing'),
    tx('income', 50000, '2026-12-01', 'inc-salary'), tx('expense', 12000, '2026-12-05', 'food'), tx('expense', 5000, '2026-12-06', 'savings'),
  ] });
  it('compares a month in progress with the same days last month', () => {
    const r = buildReport(d, '2026-12', '2026-12-10');
    expect(r).toMatchObject({ partial: true, previousToDate: { spent: 10000 }, biggest: { categoryId: 'food', spent: 12000 } });
    expect(r.insights.join(' ')).toContain('£70.00 more than at this point in November');
    expect(r.insights.join(' ')).toContain('10% of this month');
  });
  it('compares finished months in full', () => expect(buildReport(d, '2026-12', '2027-01-03').previousToDate.spent).toBe(30000));
  it('says nothing without data', () => expect(buildReport(snap(), '2026-12', '2026-12-10').insights).toEqual([]));
  it('builds series', () => {
    expect(monthSeries(d, '2026-12', 2)).toEqual([{ period: '2026-11', income: 45000, spent: 30000 }, { period: '2026-12', income: 50000, spent: 17000 }]);
    expect(cumulative(summarise(d, '2026-12'), '2026-12-07')).toEqual([0, 0, 0, 0, 12000, 17000, 17000]);
  });
  it('paces goals', () => expect(goalPace(0, 120000, '2027-12-27', '2026-12-27')).toBe(10000));
});

describe('notifications', () => {
  const on = (x = {}) => ({ notifications: { ...mergeSettings().notifications, enabled: true, enabledOn: '2026-12-01', ...x } });
  const at = (s: string) => new Date(s);
  const keys = (d: Snapshot, t: string, sent: string[] = []) => dueNotices(d, new Set(sent), at(t)).map((x) => x.key);
  it('covers upcoming, today and overdue', () => {
    const d = snap({ bills: [bill()] }, on());
    expect(keys(d, '2026-12-16T10:00')).toEqual([]);
    expect(keys(d, '2026-12-17T10:00')).toEqual(['upcoming:b1:2026-12-20']);
    expect(keys(d, '2026-12-17T10:00', ['upcoming:b1:2026-12-20'])).toEqual([]);
    expect(keys(d, '2026-12-20T10:00')).toEqual(['today:b1:2026-12-20']);
    expect(keys(d, '2026-12-22T10:00')).toEqual(['overdue:b1:2026-12-20:2026-12-22']);
  });
  it('waits for the chosen time, quiet hours and switches', () => {
    expect(keys(snap({ bills: [bill()] }, on()), '2026-12-20T08:30')).toEqual([]);
    expect(keys(snap({ bills: [bill()] }, on()), '2026-12-20T23:00')).toEqual([]);
    expect(keys(snap({ bills: [bill()] }), '2026-12-20T10:00')).toEqual([]);
    expect(keys(snap({ bills: [bill({ reminder: 'off' })] }, on()), '2026-12-20T10:00')).toEqual([]);
    const q = mergeSettings().notifications;
    expect([at('2026-12-20T23:00'), at('2026-12-20T07:59'), at('2026-12-20T08:00')].map((x) => inQuietHours(q, x))).toEqual([true, true, false]);
  });
  it('keeps amounts off the lock screen unless allowed', () => {
    const text = (x = {}) => dueNotices(snap({ bills: [bill()] }, on(x)), new Set(), at('2026-12-20T10:00'))[0].body;
    expect(text()).not.toContain('11.99');
    expect(text({ showAmounts: true })).toContain('£11.99');
  });
  it('sends summaries for finished periods only', () => {
    const d = snap({ transactions: [tx('expense', 5000, '2026-12-24', 'food')] }, on({ weekly: true, monthly: true }));
    expect(keys(d, '2026-12-27T10:00')).toEqual(['weekly:2026-12-27']);
    expect(keys(d, '2027-01-02T10:00', ['weekly:2026-12-27'])).toEqual(['monthly:2026-12']);
  });
});

describe('calendar', () => {
  it('writes valid recurring events', () => {
    expect(recurrence(bill({ anchorDay: 31 }))).toBe('FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    const s = billsToICS([bill({ name: 'Rent, flat; 2' })], mergeSettings(), new Date('2026-12-01T00:00:00Z'));
    expect(s).toContain('SUMMARY:Rent\\, flat\\; 2 · £11.99');
    expect(s).toContain('TRIGGER:-P2DT15H0M');
    expect(s).toContain('TRIGGER:P0DT9H0M');
    expect(s.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});

describe('backup', () => {
  const d = snap({ transactions: [tx('expense', 1250, '2026-12-01', 'food', { title: '=SUM(1), "x"\nline', method: 'cash' }), tx('income', 45000, '2026-11-28', 'inc-salary', { period: '2026-12' })], bills: [bill()] });
  it('round-trips JSON', () => expect(fromJSON(toJSON(d))).toEqual(d));
  it('rejects bad files with a reason', () => {
    expect(() => fromJSON('nope')).toThrow(/valid JSON/);
    expect(() => fromJSON('{"app":"other"}')).toThrow(/isn't a Tally backup/);
    const bad = JSON.parse(toJSON(d)); bad.data.transactions[0].amount = 'x';
    expect(() => fromJSON(JSON.stringify(bad))).toThrow(/transactions › 0 › amount/);
  });
  it('round-trips CSV and defuses formulas', () => {
    const csv = toCSV(d);
    expect(csv).toContain(`"'=SUM(1)`);
    const back = fromCSV(csv, d.categories, () => 'new');
    expect(back.categories).toEqual([]);
    expect(back.transactions.map(({ createdAt: _, ...t }) => t)).toEqual([...d.transactions].reverse().map(({ createdAt: _, ...t }) => t));
  });
  it('stops at a bad CSV row', () => expect(() => fromCSV('date,type,title,amount\n2026-13-01,expense,x,5', [], () => 'n')).toThrow(/Row 2/));
});
