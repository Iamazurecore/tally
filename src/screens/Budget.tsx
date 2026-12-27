import { CalendarRange, Copy, Pencil, PieChart, Plus, Trash2 } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { copyBudget, deleteBudget, setCarryover } from '../db/actions';
import { monthBudget, sum, summarise, viewCustomBudget, type BudgetView } from '../lib/budget';
import { fmtFull, fmtShort, periodMonth, shiftPeriod } from '../lib/dates';
import { percent } from '../lib/money';
import type { Carryover } from '../lib/types';
import { AllocationStrip, BudgetRow } from '../components/blocks';
import { CatIcon } from '../components/icons';
import { Confirm } from '../components/Sheet';
import { Button, Card, Empty, Field, IconButton, Note, Page, PeriodSwitcher, Row, Section, Segmented, Select, TextButton } from '../components/ui';
import { useApp } from '../state/app';

export const CARRY_OPTIONS: { value: Carryover; label: string }[] = [
  { value: 'none', label: 'Start fresh' }, { value: 'unspent', label: 'Carry unspent money' }, { value: 'both', label: 'Carry unspent and overspent' },
];

function BudgetBody({ view, onEdit }: { view: BudgetView; onEdit: (categoryId?: string) => void }) {
  const { m, cat } = useApp();
  const over = view.unallocated < 0;
  return (
    <>
      <Card className="mt-3">
        <p className="text-ink-2">{over ? 'Allocated beyond what you have' : 'Left to allocate'}</p>
        <p className={`figure mt-1 text-[2.5rem] ${over ? 'text-warn' : ''}`}>{m(Math.abs(view.unallocated))}</p>
        <div className="mt-4"><AllocationStrip view={view} /></div>
        <p className="num mt-2.5 text-xs text-ink-2">{m(view.allocated)} of {m(view.pot)} allocated{view.pot > 0 && ` · ${percent(view.allocatedShare)}`}</p>
        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-4">
          {[[view.limitTotal === view.allocated ? 'Planned' : 'With carryover', view.limitTotal], ['Actual', view.spentPlanned], [view.limitTotal - view.spentPlanned < 0 ? 'Over' : 'Left', Math.abs(view.limitTotal - view.spentPlanned)]].map(([l, v]) => (
            <div key={l} className="min-w-0"><p className="text-xs text-ink-3">{l}</p><p className="num mt-0.5 truncate font-medium">{m(v as number, { whole: true })}</p></div>
          ))}
        </div>
      </Card>
      <Section title="Categories" action={<TextButton onClick={() => onEdit()}>Add category</TextButton>}>
        <Card rows>{view.lines.map((l) => <BudgetRow key={l.categoryId} line={l} onClick={() => onEdit(l.categoryId)} />)}</Card>
      </Section>
      {view.unplanned.length > 0 && (
        <Section title="Not in your plan" action={<span className="num text-xs text-ink-2">{m(sum(view.unplanned, (u) => u.spent))}</span>}>
          <Card rows>{view.unplanned.map((u) => (
            <button key={u.categoryId} type="button" onClick={() => onEdit(u.categoryId)} className="press flex min-h-16 w-full items-center gap-3 py-2.5 text-left">
              <CatIcon cat={cat(u.categoryId)} />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{cat(u.categoryId).name}</span><span className="text-xs text-tint">Set a limit</span></span>
              <span className="num">{m(u.spent)}</span>
            </button>
          ))}</Card>
        </Section>
      )}
    </>
  );
}

function Monthly() {
  const { data, period, m, open, run, toast } = useApp();
  const s = useMemo(() => summarise(data, period), [data, period]);
  const budget = monthBudget(data, period);
  const prev = shiftPeriod(period, -1);
  const last = monthBudget(data, prev);
  const edit = (categoryId?: string) => open({ kind: 'allocation', period, categoryId });
  const copy = async () => { if (await run(async () => { await copyBudget(prev, period); return true; })) toast(`Copied from ${periodMonth(prev)}`); };
  return (
    <>
      <div className="mt-4"><PeriodSwitcher /></div>
      {budget?.allocations.length ? (
        <>
          <BudgetBody view={s.budget} onEdit={edit} />
          <Section title="Carryover">
            <Card rows><Field label="From last month">{(id) => <Select id={id} value={budget.carryover} options={CARRY_OPTIONS} onChange={(v) => void run(() => setCarryover(period, v))} />}</Field></Card>
            <Note>Choose what {periodMonth(period)} takes on from {periodMonth(prev)}'s limits, category by category.</Note>
          </Section>
        </>
      ) : (
        <div className="mt-4">
          <Empty icon={PieChart} title={`Plan ${periodMonth(period)}`} text={s.income > 0 ? `You have ${m(s.budget.pot)} to plan with. Decide where it goes before you spend it.` : 'Decide where your money goes before you spend it. Add income too, so you can see what is left.'}
            action={<div className="flex flex-wrap justify-center gap-2.5">
              <Button icon={Plus} onClick={() => edit()}>Add a category</Button>
              {!!last?.allocations.length && <Button variant="quiet" icon={Copy} onClick={copy}>Copy {periodMonth(prev)}</Button>}
            </div>} />
        </div>
      )}
    </>
  );
}

function CustomList() {
  const { data, today, m, open } = useApp();
  const navigate = useNavigate();
  const list = data.budgets.filter((b) => b.kind === 'custom').sort((a, b) => b.start!.localeCompare(a.start!));
  if (!list.length) return <div className="mt-4"><Empty icon={CalendarRange} title="Budget for any dates" text="Useful for a trip, a term or the weeks between paydays." action={<Button onClick={() => open({ kind: 'custom-budget' })}>New period</Button>} /></div>;
  return (
    <Card rows className="mt-4">
      {list.map((b) => {
        const v = viewCustomBudget(data, b);
        const when = today < b.start! ? 'Upcoming' : today > b.end! ? 'Finished' : 'Active';
        return <Row key={b.id} label={<span className="font-medium">{b.name}</span>} sub={`${fmtShort(b.start!)} – ${fmtFull(b.end!)} · ${when}`} value={`${m(v.spentPlanned, { whole: true })} of ${m(v.limitTotal, { whole: true })}`} chevron onClick={() => navigate(`/budget/${b.id}`)} />;
      })}
    </Card>
  );
}

export function Budget() {
  const { open, period } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = params.get('view') === 'custom' ? 'custom' : 'month';
  return (
    <Page title="Budget" action={<IconButton icon={Plus} label={tab === 'month' ? 'Plan a category' : 'New budget period'} onClick={() => open(tab === 'month' ? { kind: 'allocation', period } : { kind: 'custom-budget' })} />}>
      <Segmented label="Budget type" value={tab} onChange={(v) => setParams(v === 'custom' ? { view: 'custom' } : {}, { replace: true })} options={[{ value: 'month', label: 'Monthly' }, { value: 'custom', label: 'Custom periods' }]} />
      {tab === 'month' ? <Monthly /> : <CustomList />}
    </Page>
  );
}

export function CustomBudget() {
  const { id } = useParams();
  const { data, open, run } = useApp();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const b = data.budgets.find((x) => x.id === id && x.kind === 'custom');
  if (!b) return <Navigate to="/budget?view=custom" replace />;
  const view = viewCustomBudget(data, b);
  const edit = (categoryId?: string) => open({ kind: 'allocation', budgetId: b.id, categoryId });
  return (
    <Page title={b.name!} back="/budget?view=custom" action={<IconButton icon={Pencil} label="Edit budget" onClick={() => open({ kind: 'custom-budget', id: b.id })} />}>
      <p className="-mt-2 text-ink-2">{fmtShort(b.start!)} – {fmtFull(b.end!)}</p>
      <BudgetBody view={view} onEdit={edit} />
      {!view.lines.length && <Note>Add a category to start planning.</Note>}
      <Button variant="danger" icon={Trash2} className="mt-7 w-full" onClick={() => setConfirming(true)}>Delete budget</Button>
      <AnimatePresence>{confirming && <Confirm title={`Delete ${b.name}?`} text="The plan is removed. Your transactions stay." action="Delete" onClose={() => setConfirming(false)}
        onConfirm={() => { setConfirming(false); navigate('/budget?view=custom', { replace: true }); void run(() => deleteBudget(b.id)); }} />}</AnimatePresence>
    </Page>
  );
}
