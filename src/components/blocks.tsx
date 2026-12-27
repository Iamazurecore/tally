import { AlertCircle, Check } from 'lucide-react';
import { lazy, memo, Suspense } from 'react';
import { sum, type BudgetLine, type BudgetView } from '../lib/budget';
import { alreadyRecorded, billStatus, frequencyLabel } from '../lib/bills';
import { fmtDay, fmtShort, relativeDue } from '../lib/dates';
import { percent } from '../lib/money';
import type { MonthPoint } from '../lib/reports';
import type { Bill, Minor, Transaction } from '../lib/types';
import { markPaid } from '../db/actions';
import { useApp, useRunTap } from '../state/app';
import { CatIcon, hue, ICONS } from './icons';
import { cx, Progress } from './ui';
import { Link } from 'react-router-dom';

const LazyIncomeExpense = lazy(() => import('./charts'));
export const IncomeExpense = memo(({ points }: { points: MonthPoint[] }) => (
  <Suspense fallback={<div className="h-52" />}><LazyIncomeExpense points={points} /></Suspense>
));

export function TxRow({ t, showDate = true }: { t: Transaction; showDate?: boolean }) {
  const { cat, m, open, today } = useApp();
  const c = cat(t.categoryId);
  const income = t.type === 'income';
  const sub = [c.name !== t.title && c.name, showDate && fmtDay(t.date, today), !showDate && !income && t.method && { card: 'Card', cash: 'Cash', other: 'Other' }[t.method]].filter(Boolean).join(' · ');
  return (
    <button type="button" onClick={() => open({ kind: 'transaction', id: t.id })} className="press flex w-full min-h-16 items-center gap-3 py-2.5 text-left">
      <CatIcon cat={c} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{t.title}</span>
        <span className="block truncate text-xs text-ink-3">{sub || (income ? 'Income' : 'Expense')}</span>
      </span>
      <span className={cx('num shrink-0 font-medium', income && 'text-good')}>
        <span className="sr-only">{income ? 'Income' : 'Expense'} </span>{m(income ? t.amount : -t.amount, { sign: true })}
      </span>
    </button>
  );
}

/** Share of spending as filled columns. The full column height is 100%. */
export function CategoryColumns({ items }: { items: { categoryId: string; spent: Minor }[] }) {
  const { cat, m } = useApp();
  const total = sum(items, (i) => i.spent);
  const top = items.length > 5 ? items.slice(0, 4) : items;
  const rest = items.slice(top.length);
  const cols = [
    ...top.map((i) => ({ ...cat(i.categoryId), key: i.categoryId, spent: i.spent })),
    ...(rest.length ? [{ key: 'rest', name: `${rest.length} more`, icon: 'circle-ellipsis', color: 'ash', spent: sum(rest, (r) => r.spent) }] : []),
  ];
  return (
    <div>
      <div className="flex gap-2" aria-hidden>
        {cols.map((c) => {
          const Icon = ICONS[c.icon] ?? ICONS.tag;
          return (
            <div key={c.key} className="min-w-0 flex-1 text-center" title={`${c.name}: ${m(c.spent)}`}>
              <p className="num text-xs text-ink-2">{percent(c.spent / total)}</p>
              <div className="mt-1.5 flex h-24 items-end overflow-hidden rounded-[14px] bg-well">
                <div className="w-full rounded-t-[10px] transition-[height] duration-500 ease-out" style={{ height: `${Math.max(3, (c.spent / total) * 100)}%`, background: hue(c.color) }} />
              </div>
              <Icon size={16} strokeWidth={1.9} className="mx-auto mt-2 text-ink-2" />
            </div>
          );
        })}
      </div>
      <ul className="mt-4 space-y-2">
        {cols.map((c) => (
          <li key={c.key} className="flex items-center gap-2.5 text-xs">
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: hue(c.color) }} />
            <span className="min-w-0 flex-1 truncate text-ink-2">{c.name}</span>
            <span className="num">{m(c.spent)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The plan as one strip: a segment per category, with an empty tail for money not allocated yet. */
export function AllocationStrip({ view }: { view: BudgetView }) {
  const { cat } = useApp();
  const scale = Math.max(view.pot, view.allocated, 1);
  return (
    <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-well" role="img" aria-label={`${percent(view.allocated / scale)} allocated across ${view.lines.length} categories`}>
      {view.lines.filter((l) => l.amount > 0).map((l) => (
        <span key={l.categoryId} className="h-full min-w-[3px] rounded-[3px] transition-[width] duration-500" style={{ width: `${(l.amount / scale) * 100}%`, background: hue(cat(l.categoryId).color) }} />
      ))}
    </div>
  );
}

export function BudgetRow({ line, onClick }: { line: BudgetLine; onClick: () => void }) {
  const { cat, m } = useApp();
  const c = cat(line.categoryId);
  const status = line.remaining < 0
    ? c.savings ? `${m(-line.remaining)} more than planned` : `${m(-line.remaining)} over`
    : line.limit > 0 && line.remaining === 0 ? 'Fully used' : `${m(line.remaining)} left`;
  const tone = line.state === 'over' ? 'text-over' : line.state === 'near' && line.remaining > 0 ? 'text-warn' : 'text-ink-2';
  return (
    <button type="button" onClick={onClick} className="press flex w-full items-center gap-3 py-3.5 text-left">
      <CatIcon cat={c} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate font-medium">{c.name}</span>
          <span className="num shrink-0 text-xs text-ink-2"><span className="text-ink">{m(line.spent, { whole: true })}</span> of {m(line.limit, { whole: true })}</span>
        </span>
        <span className="my-2 block"><Progress ratio={line.ratio} height={6} label={`${c.name} budget used`} color={line.state === 'over' ? 'var(--over)' : hue(c.color)} /></span>
        <span className="flex justify-between gap-3 text-xs">
          <span className={cx('num flex items-center gap-1', tone)}>{line.state === 'over' && <AlertCircle size={13} aria-hidden />}{status}</span>
          {line.carry !== 0 && <span className="num text-ink-3">{m(line.carry, { sign: true, whole: true })} carried over</span>}
        </span>
      </span>
    </button>
  );
}

export function BillRow({ bill }: { bill: Bill }) {
  const { data, cat, m, today, open, toast } = useApp();
  const run = useRunTap('pay');
  const status = billStatus(bill, today);
  const pay = async () => {
    if (alreadyRecorded(bill, data.transactions, data.payments, today)) return open({ kind: 'pay', id: bill.id });
    const undo = await run(() => markPaid(bill.id, bill.nextDue));
    if (undo) toast(`${bill.name} paid and added to expenses`, undo);
  };
  return (
    <div className="flex min-h-16 items-center">
      <Link to={`/bills/${bill.id}`} className="press flex min-w-0 flex-1 items-center gap-3 py-2.5">
        <CatIcon cat={cat(bill.categoryId)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{bill.name}</span>
          <span className="block truncate text-xs text-ink-3">
            <span className={cx(status === 'overdue' && 'text-over', status === 'today' && 'text-warn')}>{relativeDue(bill.nextDue, today)}</span> · {status === 'today' ? frequencyLabel(bill) : fmtShort(bill.nextDue)}
          </span>
        </span>
        <span className="num shrink-0 font-medium">{m(bill.amount)}</span>
      </Link>
      <button type="button" onClick={pay} aria-label={`Mark ${bill.name} as paid`} title="Mark as paid" className="press -mr-2 ml-1 grid size-11 shrink-0 place-items-center">
        <span className="grid size-7 place-items-center rounded-full border border-ink-3 text-ink-2"><Check size={15} aria-hidden /></span>
      </button>
    </div>
  );
}
