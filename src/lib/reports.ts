import { sum, summarise, totals, txPeriod, type MonthSummary } from './budget';
import { addDays, diffDays, periodMonth, shiftPeriod } from './dates';
import { money, percent } from './money';
import type { ISODate, Minor, PeriodKey, Snapshot } from './types';

export interface MonthPoint { period: PeriodKey; income: Minor; spent: Minor }

export function monthSeries(data: Snapshot, last: PeriodKey, count = 6): MonthPoint[] {
  const points = Array.from({ length: count }, (_, i) => ({ period: shiftPeriod(last, i - count + 1), income: 0, spent: 0 }));
  const index = new Map(points.map((p) => [p.period, p]));
  for (const t of data.transactions) {
    const p = index.get(txPeriod(t, data.settings));
    if (p) p[t.type === 'income' ? 'income' : 'spent'] += t.amount;
  }
  return points;
}

/** Running total of spending by day of the month. Stops at `today` for the month in progress. */
export function cumulative(m: MonthSummary, today: ISODate): Minor[] {
  const days = diffDays(m.start, m.end < today ? m.end : today) + 1;
  if (days <= 0) return [];
  const daily = new Array<number>(days).fill(0);
  for (const t of m.txs) {
    const i = diffDays(m.start, t.date);
    if (t.type === 'expense' && i >= 0 && i < days) daily[i] += t.amount;
  }
  let run = 0;
  return daily.map((d) => (run += d));
}

export interface Report {
  month: MonthSummary;
  previous: MonthSummary;
  /** Same number of days into the previous month, so a half-finished month compares fairly. */
  previousToDate: { income: Minor; spent: Minor };
  partial: boolean;
  savingsPlanned: Minor;
  biggest: { categoryId: string; spent: Minor } | null;
  insights: string[];
}

export function buildReport(data: Snapshot, period: PeriodKey, today: ISODate): Report {
  const cur = data.settings.currency;
  const month = summarise(data, period);
  const previous = summarise(data, shiftPeriod(period, -1));
  const partial = today >= month.start && today < month.end;
  const cutoff = partial ? addDays(previous.start, diffDays(month.start, today)) : previous.end;
  // Income moved to another month keeps its real date, so only clip what falls inside the month.
  const previousToDate = totals(previous.txs.filter((t) => t.date <= cutoff || !partial));

  const savings = new Set(data.categories.filter((c) => c.savings).map((c) => c.id));
  const name = (id: string) => data.categories.find((c) => c.id === id)?.name ?? 'Other';
  const living = month.byCategory.filter((c) => !savings.has(c.categoryId));
  const livingTotal = sum(living, (c) => c.spent);
  const biggest = living[0] ?? null;
  const savingsPlanned = sum(month.budget.lines.filter((l) => savings.has(l.categoryId)), (l) => l.amount);

  const insights: string[] = [];
  if (biggest) {
    insights.push(`${name(biggest.categoryId)} is your biggest cost at ${money(biggest.spent, cur)}, ${percent(biggest.spent / livingTotal)} of spending outside savings.`);
  }
  if (month.spent > 0 && previousToDate.spent > 0) {
    const diff = month.spent - previousToDate.spent;
    const than = partial ? `at this point in ${periodMonth(previous.period)}` : `in ${periodMonth(previous.period)}`;
    insights.push(diff === 0
      ? `You've spent exactly the same as ${than}.`
      : `You've spent ${money(Math.abs(diff), cur)} ${diff > 0 ? 'more' : 'less'} than ${than}.`);
  }
  const over = month.budget.lines.filter((l) => l.state === 'over').sort((a, b) => a.remaining - b.remaining);
  if (over.length) {
    insights.push(`${name(over[0].categoryId)} is ${money(-over[0].remaining, cur)} over its limit${over.length > 1 ? `, and ${over.length - 1} other ${over.length === 2 ? 'category is' : 'categories are'} over too` : ''}.`);
  } else if (month.budget.lines.length && month.budget.spentPlanned > 0) {
    insights.push(`Every planned category is within its limit, with ${money(sum(month.budget.lines, (l) => l.remaining), cur)} still unspent.`);
  }
  if (month.saved > 0 && month.income > 0) {
    insights.push(`You put ${percent(month.saved / month.income)} of this month's income into savings.`);
  }
  if (month.income > 0 && month.spent > month.income) {
    insights.push(`Spending is ${money(month.spent - month.income, cur)} above the income you've recorded.`);
  }
  const unplanned = sum(month.budget.unplanned, (u) => u.spent);
  if (month.budget.lines.length && unplanned > 0) insights.push(`${money(unplanned, cur)} went on categories that aren't in your plan.`);

  return { month, previous, previousToDate, partial, savingsPlanned, biggest, insights };
}

export const goalSaved = (data: Pick<Snapshot, 'contributions'>, goal: { id: string; starting: Minor }) =>
  goal.starting + sum(data.contributions.filter((c) => c.goalId === goal.id), (c) => c.amount);

/** Monthly amount needed to reach the target on time. Null when there is no date or nothing left. */
export function goalPace(saved: Minor, target: Minor, targetDate: ISODate | null, today: ISODate): Minor | null {
  if (!targetDate || saved >= target || targetDate <= today) return null;
  return Math.ceil((target - saved) / Math.max(1, diffDays(today, targetDate) / (365 / 12)));
}
