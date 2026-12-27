import { useState } from 'react';
import { monthBudget, summarise, viewCustomBudget } from '../lib/budget';
import { periodMonth, shiftPeriod, addDays } from '../lib/dates';
import { amountInput, parseAmount } from '../lib/money';
import { saveCustomBudget, setAllocation, setCustomAllocation } from '../db/actions';
import { Sheet } from '../components/Sheet';
import { AmountInput, Button, Card, Field, Row, TextInput } from '../components/ui';
import { useApp, useRunOnce } from '../state/app';
import { CategoryPicker } from './TransactionSheet';

export function AllocationSheet({ period: p, budgetId, categoryId, onClose }: { period?: string; budgetId?: string; categoryId?: string; onClose: () => void }) {
  const app = useApp();
  const { data, m, cat, toast } = app;
  const run = useRunOnce();
  const period = p ?? app.period;
  const budget = budgetId ? data.budgets.find((b) => b.id === budgetId) : monthBudget(data, period);
  const [old] = useState(() => budget?.allocations.find((a) => a.categoryId === categoryId));
  const taken = new Set(budget?.allocations.map((a) => a.categoryId));
  const free = data.categories.filter((c) => c.type === 'expense' && !taken.has(c.id));
  const [category, setCategory] = useState(categoryId ?? free[0]?.id ?? '');
  const [amount, setAmount] = useState(old ? amountInput(old.amount) : '');
  const [tried, setTried] = useState(false);
  const value = parseAmount(amount);
  const error = !value ? 'Enter an amount above zero.' : !category ? 'Choose a category.' : null;

  const view = budgetId && budget ? viewCustomBudget(data, budget) : summarise(data, period).budget;
  const left = view.unallocated + (old?.amount ?? 0) - (value ?? 0);
  const last = budgetId ? null : summarise(data, shiftPeriod(period, -1)).byCategory.find((c) => c.categoryId === category)?.spent ?? 0;

  const put = async (v: number | null) => {
    if (budgetId) await setCustomAllocation(budgetId, category, v);
    else await setAllocation(period, category, v, data.settings.defaultCarryover);
    return true;
  };
  const save = async () => { setTried(true); if (!error && (await run(() => put(value)))) onClose(); };
  const remove = async () => {
    const amountBefore = old!.amount;
    if (!(await run(() => put(null)))) return;
    onClose();
    toast(`${cat(category).name} removed from the plan`, () => put(amountBefore));
  };

  return (
    <Sheet title={old ? cat(category).name : 'Plan a category'} onClose={onClose} onSubmit={save} submitLabel="Save" footer={old && <Button variant="danger" onClick={remove}>Remove</Button>}>
      <AmountInput label={old ? 'Limit' : 'How much do you plan to spend?'} autoFocus value={amount} onChange={setAmount} error={tried ? error : null} />
      <Card rows>
        <Row label={left < 0 ? 'More than you have' : 'Left to allocate'} value={<span className={left < 0 ? 'text-warn' : ''}>{m(Math.abs(left))}</span>} />
        {last !== null && last > 0 && <Row label={`Spent in ${periodMonth(shiftPeriod(period, -1))}`} value={m(last)} onClick={() => setAmount(amountInput(last))} sub="Tap to use this amount" />}
      </Card>
      {!categoryId && <><h3 className="mt-5 mb-1 px-1 text-xs text-ink-2">Category</h3><CategoryPicker type="expense" value={category} onChange={setCategory} exclude={taken} /></>}
    </Sheet>
  );
}

export function CustomBudgetSheet({ id, onClose }: { id?: string; onClose: () => void }) {
  const { data, today } = useApp();
  const run = useRunOnce();
  const [old] = useState(() => data.budgets.find((b) => b.id === id));
  const [name, setName] = useState(old?.name ?? '');
  const [start, setStart] = useState(old?.start ?? today);
  const [end, setEnd] = useState(old?.end ?? addDays(today, 13));
  const [pot, setPot] = useState(old?.pot ? amountInput(old.pot) : '');
  const [tried, setTried] = useState(false);
  const value = pot ? parseAmount(pot) : null;
  const nameError = !name.trim() ? 'Give it a name.' : null;
  const dateError = !start || !end ? 'Choose both dates.' : end < start ? 'The end date is before the start date.' : null;
  const potError = pot && value === null ? "This amount isn't valid." : null;
  const save = async () => {
    setTried(true);
    if (nameError || dateError || potError) return;
    if (await run(() => saveCustomBudget({ id: old?.id, name: name.trim(), start, end, pot: value || null, carryover: 'none' }))) onClose();
  };
  return (
    <Sheet title={old ? 'Edit budget' : 'New budget period'} onClose={onClose} onSubmit={save} submitLabel="Save">
      <Card rows>
        <Field label="Name" error={tried ? nameError : null}>{(f) => <TextInput id={f} data-autofocus={!old || undefined} value={name} maxLength={50} placeholder="Trip to Lisbon" onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Starts">{(f) => <TextInput id={f} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="Ends" error={tried ? dateError : null}>{(f) => <TextInput id={f} type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />}</Field>
        <Field label="Money to plan with" error={tried ? potError : null}>{(f) => <TextInput id={f} inputMode="decimal" value={pot} placeholder="Optional" onChange={(e) => setPot(e.target.value.replace(/[^\d.,]/g, ''))} />}</Field>
      </Card>
      <p className="mt-2 px-4 text-xs text-ink-3">Leave the amount empty to use income you receive between these dates. Expenses in this period still count in your monthly budget.</p>
    </Sheet>
  );
}
