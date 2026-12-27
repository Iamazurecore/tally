import { periodOf, periodRange, shiftPeriod } from './dates';
import type { Budget, ISODate, Minor, PeriodKey, Settings, Snapshot, Transaction } from './types';

export const sum = <T>(items: T[], pick: (t: T) => number) => items.reduce((n, t) => n + pick(t), 0);

export const txPeriod = (t: Transaction, s: Settings): PeriodKey =>
  t.type === 'income' && t.period ? t.period : periodOf(t.date, s.startDay);

export const monthBudgetId = (p: PeriodKey) => `m:${p}`;
export const monthBudget = (data: Snapshot, p: PeriodKey) =>
  data.budgets.find((b) => b.id === monthBudgetId(p));

export const inPeriod = (data: Snapshot, p: PeriodKey) =>
  data.transactions.filter((t) => txPeriod(t, data.settings) === p);

export function spendByCategory(txs: Transaction[]) {
  const m = new Map<string, Minor>();
  for (const t of txs) if (t.type === 'expense') m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + t.amount);
  return m;
}

export type LineState = 'ok' | 'near' | 'over';
export interface BudgetLine {
  categoryId: string;
  amount: Minor;
  carry: Minor;
  limit: Minor;
  spent: Minor;
  remaining: Minor;
  ratio: number;
  state: LineState;
}

/**
 * Money carried into `p` for one category. Follows the chain of consecutive monthly budgets,
 * so correcting an old transaction updates every later month.
 */
function carryInto(data: Snapshot, p: PeriodKey, categoryId: string, spendOf: (p: PeriodKey) => Map<string, Minor>): Minor {
  const budget = monthBudget(data, p);
  if (!budget || budget.carryover === 'none') return 0;
  const prev = shiftPeriod(p, -1);
  const before = monthBudget(data, prev)?.allocations.find((a) => a.categoryId === categoryId);
  if (!before) return 0;
  const left = before.amount + carryInto(data, prev, categoryId, spendOf) - (spendOf(prev).get(categoryId) ?? 0);
  return budget.carryover === 'unspent' ? Math.max(0, left) : left;
}

function makeLine(data: Snapshot, categoryId: string, amount: Minor, carry: Minor, spent: Minor): BudgetLine {
  const limit = amount + carry;
  const ratio = limit > 0 ? spent / limit : spent > 0 ? Infinity : 0;
  // Saving more than planned is good news, never a warning.
  const savings = data.categories.find((c) => c.id === categoryId)?.savings;
  const state: LineState = savings ? 'ok' : spent > limit ? 'over' : ratio >= data.settings.warnAt / 100 ? 'near' : 'ok';
  return { categoryId, amount, carry, limit, spent, remaining: limit - spent, ratio, state };
}

export interface BudgetView {
  lines: BudgetLine[];
  /** Spending in categories that have no allocation. */
  unplanned: { categoryId: string; spent: Minor }[];
  allocated: Minor;
  /** Limits including anything carried over. */
  limitTotal: Minor;
  spentPlanned: Minor;
  /** Money available to plan with. */
  pot: Minor;
  unallocated: Minor;
  allocatedShare: number;
}

export function viewBudget(data: Snapshot, budget: Budget | undefined, txs: Transaction[], pot: Minor): BudgetView {
  const spent = spendByCategory(txs);
  const cache = new Map<PeriodKey, Map<string, Minor>>();
  const spendOf = (p: PeriodKey) => {
    let m = cache.get(p);
    if (!m) cache.set(p, (m = spendByCategory(inPeriod(data, p))));
    return m;
  };
  const lines = (budget?.allocations ?? []).map((a) =>
    makeLine(data, a.categoryId, a.amount,
      budget!.kind === 'month' ? carryInto(data, budget!.period!, a.categoryId, spendOf) : 0,
      spent.get(a.categoryId) ?? 0));
  const planned = new Set(lines.map((l) => l.categoryId));
  const allocated = sum(lines, (l) => l.amount);
  return {
    lines,
    unplanned: [...spent].filter(([id]) => !planned.has(id)).map(([categoryId, s]) => ({ categoryId, spent: s }))
      .sort((a, b) => b.spent - a.spent),
    allocated,
    limitTotal: sum(lines, (l) => l.limit),
    spentPlanned: sum(lines, (l) => l.spent),
    pot,
    unallocated: pot - allocated,
    allocatedShare: pot > 0 ? allocated / pot : 0,
  };
}

export interface MonthSummary {
  period: PeriodKey;
  start: ISODate;
  end: ISODate;
  txs: Transaction[];
  income: Minor;
  spent: Minor;
  saved: Minor;
  opening: Minor;
  available: Minor;
  budget: BudgetView;
  /** Planned money not spent yet. */
  stillPlanned: Minor;
  afterPlans: Minor;
  byCategory: { categoryId: string; spent: Minor }[];
}

export const totals = (txs: Transaction[]) => ({
  income: sum(txs, (t) => (t.type === 'income' ? t.amount : 0)),
  spent: sum(txs, (t) => (t.type === 'expense' ? t.amount : 0)),
});

export function summarise(data: Snapshot, period: PeriodKey): MonthSummary {
  const { settings } = data;
  const txs = inPeriod(data, period);
  const { income, spent } = totals(txs);
  const savingsIds = new Set(data.categories.filter((c) => c.savings).map((c) => c.id));
  const saved = sum(txs, (t) => (t.type === 'expense' && savingsIds.has(t.categoryId) ? t.amount : 0));

  let opening = 0;
  if (settings.rollBalance) {
    const before = totals(data.transactions.filter((t) => txPeriod(t, settings) < period));
    opening = before.income - before.spent;
  }
  const available = opening + income - spent;
  const budget = viewBudget(data, monthBudget(data, period), txs, income + opening);

  // Carried money only sits inside the balance when balances roll over too. Otherwise counting
  // it here would subtract money this month never had.
  const stillPlanned = sum(budget.lines, (l) =>
    Math.max(0, (settings.rollBalance ? l.limit : Math.min(l.amount, l.limit)) - l.spent));

  return {
    period, ...periodRange(period, settings.startDay), txs, income, spent, saved, opening, available, budget,
    stillPlanned, afterPlans: available - stillPlanned,
    byCategory: [...spendByCategory(txs)].map(([categoryId, s]) => ({ categoryId, spent: s }))
      .sort((a, b) => b.spent - a.spent),
  };
}

export function viewCustomBudget(data: Snapshot, b: Budget) {
  const txs = data.transactions.filter((t) => t.date >= b.start! && t.date <= b.end!);
  return viewBudget(data, b, txs, b.pot ?? totals(txs).income);
}
