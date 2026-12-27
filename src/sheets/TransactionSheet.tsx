import { Plus } from 'lucide-react';
import { useState } from 'react';
import { deleteTransaction, saveTransaction } from '../db/actions';
import { periodLabel, periodOf, shiftPeriod } from '../lib/dates';
import { amountInput, parseAmount } from '../lib/money';
import type { Category, PayMethod, TxType } from '../lib/types';
import { CatIcon } from '../components/icons';
import { Sheet } from '../components/Sheet';
import { AmountInput, Button, Card, cx, Field, Segmented, Select, TextInput } from '../components/ui';
import { useApp, useRunOnce } from '../state/app';
import { CategorySheet } from './CategorySheet';
import { AnimatePresence } from 'framer-motion';

export function CategoryPicker({ type, value, onChange, exclude }: { type: TxType; value: string; onChange: (id: string) => void; exclude?: Set<string> }) {
  const { data } = useApp();
  const [adding, setAdding] = useState(false);
  const list = data.categories.filter((c) => c.type === type && !exclude?.has(c.id));
  const cell = 'press flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5';
  return (
    <>
      <div role="group" aria-label="Category" className="grid grid-cols-4 gap-1">
        {list.map((c: Category) => (
          <button key={c.id} type="button" aria-pressed={c.id === value} onClick={() => onChange(c.id)} className={cx(cell, c.id === value && 'bg-raised')}>
            <CatIcon cat={c} />
            <span className={cx('line-clamp-2 w-full text-center text-micro leading-tight break-words', c.id === value ? 'text-ink' : 'text-ink-2')}>{c.name}</span>
          </button>
        ))}
        <button type="button" onClick={() => setAdding(true)} className={cell}>
          <span className="grid size-10 place-items-center rounded-full bg-raised text-ink-2"><Plus size={18} aria-hidden /></span>
          <span className="text-micro leading-tight text-ink-2">New</span>
        </button>
      </div>
      <AnimatePresence>{adding && <CategorySheet type={type} onClose={() => setAdding(false)} onSaved={onChange} />}</AnimatePresence>
    </>
  );
}

export function TransactionSheet({ id, type: startType = 'expense', categoryId, onClose }: { id?: string; type?: TxType; categoryId?: string; onClose: () => void }) {
  const { data, today, cat, m, toast } = useApp();
  const run = useRunOnce();
  const [old] = useState(() => data.transactions.find((t) => t.id === id));
  const lastUsed = (t: TxType) => data.transactions.find((x) => x.type === t && !cat(x.categoryId).savings)?.categoryId ?? (t === 'income' ? 'inc-salary' : 'food');
  const startDay = data.settings.startDay;

  const [type, setType] = useState<TxType>(old?.type ?? startType);
  const [amount, setAmount] = useState(old ? amountInput(old.amount) : '');
  const [title, setTitle] = useState(old?.title ?? '');
  const [category, setCategory] = useState(old?.categoryId ?? categoryId ?? lastUsed(startType));
  const [date, setDate] = useState(old?.date ?? today);
  const [method, setMethod] = useState<PayMethod>(old?.method ?? data.transactions.find((t) => t.method)?.method ?? 'card');
  const [notes, setNotes] = useState(old?.notes ?? '');
  const [period, setPeriod] = useState<string>(old?.period ?? '');
  const [tried, setTried] = useState(false);

  const value = parseAmount(amount);
  const income = type === 'income';
  const amountError = !value || value <= 0 ? 'Enter an amount above zero.' : null;
  const titleError = !income && !title.trim() ? 'Add a title so you can find it later.' : null;
  const dateError = !date ? 'Choose a date.' : null;
  const natural = date ? periodOf(date, startDay) : periodOf(today, startDay);

  const twin = !old && !income && value ? data.transactions.find((t) => t.type === 'expense' && t.amount === value && t.date === date && t.title.trim().toLowerCase() === title.trim().toLowerCase()) : undefined;

  const save = async () => {
    setTried(true);
    if (amountError || titleError || dateError) return;
    const done = await run(() => saveTransaction({
      id: old?.id, type, amount: value!, title: title.trim() || cat(category).name, categoryId: category, date, notes: notes.trim(),
      ...(income ? { period: period && period !== natural ? period : null } : { method }),
    }));
    if (!done) return;
    onClose();
    toast(old ? 'Changes saved' : income ? 'Income added' : 'Expense added');
  };
  const remove = async () => {
    const bill = data.payments.some((p) => p.txId === old!.id);
    const undo = await run(() => deleteTransaction(old!.id));
    if (!undo) return;
    onClose();
    toast(bill ? `${old!.title} deleted. The bill stays marked as paid.` : `${old!.title} deleted`, undo);
  };

  return (
    <Sheet title={old ? (income ? 'Edit income' : 'Edit expense') : income ? 'New income' : 'New expense'} onClose={onClose} onSubmit={save} submitLabel="Save"
      footer={old && <Button variant="danger" onClick={remove}>Delete</Button>}>
      {!old && (
        <Segmented label="Type" value={type} onChange={(t) => { setType(t); setCategory(lastUsed(t)); }} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />
      )}
      <div className="pt-3"><AmountInput autoFocus={!old} value={amount} onChange={setAmount} error={tried ? amountError : null} /></div>
      <Card rows>
        <Field label="Title" error={tried ? titleError : null}>{(fid) => <TextInput id={fid} value={title} maxLength={80} placeholder={income ? cat(category).name : 'What was it?'} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label={income ? 'Date received' : 'Date'} error={tried ? dateError : null}>{(fid) => <TextInput id={fid} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        {income && (
          <Field label="Counts towards">{(fid) => (
            <Select id={fid} value={period || natural} onChange={setPeriod}
              options={[...new Set([-2, -1, 0, 1, 2].map((n) => shiftPeriod(natural, n)).concat(period || natural))].sort().map((p) => ({ value: p, label: periodLabel(p, startDay) }))} />
          )}</Field>
        )}
        <Field label="Notes">{(fid) => <TextInput id={fid} value={notes} maxLength={500} placeholder="Optional" onChange={(e) => setNotes(e.target.value)} />}</Field>
      </Card>
      {twin && <p role="status" className="mt-2 px-4 text-xs text-warn">You already have {twin.title} for {m(twin.amount)} on this date. Saving adds it again.</p>}
      {!income && (
        <div className="mt-4"><Segmented label="Payment method" value={method} onChange={setMethod} options={[{ value: 'card', label: 'Card' }, { value: 'cash', label: 'Cash' }, { value: 'other', label: 'Other' }]} /></div>
      )}
      <h3 className="mt-5 mb-1 px-1 text-xs text-ink-2">{income ? 'Source' : 'Category'}</h3>
      <CategoryPicker type={type} value={category} onChange={setCategory} />
    </Sheet>
  );
}
