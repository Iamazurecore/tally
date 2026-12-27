import { useState } from 'react';
import { markPaid, saveBill } from '../db/actions';
import { alreadyRecorded, FREQUENCIES, monthlyEquivalent } from '../lib/bills';
import { fmtDay, fmtFull } from '../lib/dates';
import { amountInput, parseAmount } from '../lib/money';
import type { Bill, Frequency, IntervalUnit } from '../lib/types';
import { Sheet } from '../components/Sheet';
import { AmountInput, Card, Field, Row, Select, Switch, TextInput } from '../components/ui';
import { useApp, useRunOnce } from '../state/app';
import { CategoryPicker } from './TransactionSheet';

const SUGGESTIONS: [string, string][] = [['Spotify', 'subscriptions'], ['Apple Music', 'subscriptions'], ['Netflix', 'subscriptions'], ['iCloud', 'subscriptions'], ['Phone', 'utilities'], ['Rent', 'housing'], ['Internet', 'utilities'], ['Gym', 'health']];

export const REMINDERS = [
  { value: 'default', label: 'Use my setting' }, { value: 'off', label: 'None' }, { value: '0', label: 'On the day' }, { value: '1', label: '1 day before' },
  { value: '2', label: '2 days before' }, { value: '3', label: '3 days before' }, { value: '7', label: '1 week before' },
];

export function BillSheet({ id, onClose }: { id?: string; onClose: () => void }) {
  const { data, today, m, toast } = useApp();
  const run = useRunOnce();
  const [old] = useState(() => data.bills.find((b) => b.id === id));
  const [name, setName] = useState(old?.name ?? '');
  const [amount, setAmount] = useState(old ? amountInput(old.amount) : '');
  const [category, setCategory] = useState(old?.categoryId ?? 'subscriptions');
  const [frequency, setFrequency] = useState<Frequency>(old?.frequency ?? 'monthly');
  const [every, setEvery] = useState(String(old?.every ?? 2));
  const [unit, setUnit] = useState<IntervalUnit>(old?.unit ?? 'month');
  const [nextDue, setNextDue] = useState(old?.nextDue ?? today);
  const [reminder, setReminder] = useState(String(old?.reminder ?? 'default'));
  const [notes, setNotes] = useState(old?.notes ?? '');
  const [tried, setTried] = useState(false);

  const value = parseAmount(amount);
  const n = Number(every);
  const errors = {
    amount: !value ? 'Enter an amount above zero.' : null,
    name: !name.trim() ? 'Give the bill a name.' : null,
    due: !nextDue ? 'Choose the next due date.' : null,
    every: frequency === 'custom' && !(Number.isInteger(n) && n >= 1 && n <= 365) ? 'Use a whole number from 1 to 365.' : null,
  };
  const cadence = { frequency, every: frequency === 'custom' ? n || 1 : 1, unit };

  const save = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    const r: Bill['reminder'] = reminder === 'default' || reminder === 'off' ? reminder : Number(reminder);
    if (await run(() => saveBill({ id: old?.id, name: name.trim(), amount: value!, categoryId: category, ...cadence, nextDue, reminder: r, notes: notes.trim() }))) {
      onClose();
      toast(old ? 'Changes saved' : `${name.trim()} added`);
    }
  };

  return (
    <Sheet title={old ? 'Edit bill' : 'New bill'} onClose={onClose} onSubmit={save} submitLabel="Save">
      <AmountInput autoFocus={!old} value={amount} onChange={setAmount} error={tried ? errors.amount : null} />
      {!old && (
        <div className="scroll-x -mx-4 mb-4 flex gap-2 px-4">
          {SUGGESTIONS.map(([s, c]) => (
            <button key={s} type="button" aria-pressed={name === s} onClick={() => { setName(s); setCategory(data.categories.some((x) => x.id === c) ? c : 'other'); }}
              className={`press min-h-11 shrink-0 rounded-full px-4 text-xs font-medium ${name === s ? 'bg-raised text-ink' : 'bg-surface text-ink-2'}`}>{s}</button>
          ))}
        </div>
      )}
      <Card rows>
        <Field label="Name" error={tried ? errors.name : null}>{(f) => <TextInput id={f} value={name} maxLength={60} placeholder="Bill name" onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Repeats">{(f) => <Select id={f} value={frequency} onChange={setFrequency} options={FREQUENCIES.map((x) => ({ value: x.id, label: x.label }))} />}</Field>
        {frequency === 'custom' && (
          <Field label="Every" error={tried ? errors.every : null}>{(f) => (
            <span className="flex items-center justify-end gap-3">
              <TextInput id={f} inputMode="numeric" value={every} maxLength={3} className="max-w-16" onChange={(e) => setEvery(e.target.value.replace(/\D/g, ''))} />
              <Select label="Unit" value={unit} onChange={setUnit} options={(['day', 'week', 'month', 'year'] as const).map((u) => ({ value: u, label: n === 1 ? u : `${u}s` }))} />
            </span>
          )}</Field>
        )}
        <Field label="Next due" error={tried ? errors.due : null}>{(f) => <TextInput id={f} type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} />}</Field>
        <Field label="Reminder">{(f) => <Select id={f} value={reminder} onChange={setReminder} options={REMINDERS} />}</Field>
        <Field label="Notes">{(f) => <TextInput id={f} value={notes} maxLength={500} placeholder="Optional" onChange={(e) => setNotes(e.target.value)} />}</Field>
      </Card>
      {!!value && frequency !== 'monthly' && <p className="num mt-2 px-4 text-xs text-ink-2">About {m(monthlyEquivalent({ ...cadence, amount: value }))} a month</p>}
      <h3 className="mt-5 mb-1 px-1 text-xs text-ink-2">Category</h3>
      <CategoryPicker type="expense" value={category} onChange={setCategory} />
    </Sheet>
  );
}

export function PaySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, today, m, toast } = useApp();
  const run = useRunOnce();
  // Fixed when the form opens: paying moves the bill to its next date while the form slides away.
  const [b] = useState(() => data.bills.find((x) => x.id === id));
  const [found] = useState(() => b && alreadyRecorded(b, data.transactions, data.payments, today));
  const [date, setDate] = useState(today);
  const [record, setRecord] = useState(!found);
  const pay = async () => {
    const undo = await run(() => markPaid(id, b!.nextDue, { paidDate: date || today, record }));
    if (undo) { onClose(); toast(`${b?.name} marked as paid`, undo); }
  };
  if (!b) return null;
  return (
    <Sheet title="Mark as paid" onClose={onClose} onSubmit={pay} submitLabel="Mark as paid">
      <Card rows>
        <Row label={b.name} value={m(b.amount)} sub={`Due ${fmtFull(b.nextDue)}`} />
        <Field label="Date paid">{(f) => <TextInput id={f} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Switch label="Add to expenses" sub={found ? `You already recorded ${m(found.amount)} for ${found.title} (${fmtDay(found.date, today)}). Turning this on counts it twice.` : "Turn off if you've already recorded it"} checked={record} onChange={setRecord} />
      </Card>
    </Sheet>
  );
}
