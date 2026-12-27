import { useState } from 'react';
import { addContribution, saveGoal } from '../db/actions';
import { COLORS } from '../lib/defaults';
import { amountInput, parseAmount } from '../lib/money';
import { goalSaved } from '../lib/reports';
import { hue } from '../components/icons';
import { Sheet } from '../components/Sheet';
import { AmountInput, Card, cx, Field, Switch, TextInput } from '../components/ui';
import { useApp, useRunOnce } from '../state/app';

export function GoalSheet({ id, onClose }: { id?: string; onClose: () => void }) {
  const { data, toast } = useApp();
  const run = useRunOnce();
  const [old] = useState(() => data.goals.find((g) => g.id === id));
  const [name, setName] = useState(old?.name ?? '');
  const [target, setTarget] = useState(old ? amountInput(old.target) : '');
  const [starting, setStarting] = useState(old?.starting ? amountInput(old.starting) : '');
  const [date, setDate] = useState(old?.targetDate ?? '');
  const [color, setColor] = useState(old?.color ?? COLORS[data.goals.length % 7]);
  const [tried, setTried] = useState(false);
  const value = parseAmount(target);
  const start = starting ? parseAmount(starting) : 0;
  const save = async () => {
    setTried(true);
    if (!value || !name.trim() || start === null) return;
    if (await run(() => saveGoal({ id: old?.id, name: name.trim(), target: value, starting: start, targetDate: date || null, color }))) {
      onClose();
      toast(old ? 'Changes saved' : `${name.trim()} added`);
    }
  };
  return (
    <Sheet title={old ? 'Edit goal' : 'New goal'} onClose={onClose} onSubmit={save} submitLabel="Save">
      <AmountInput label="Target" autoFocus={!old} value={target} onChange={setTarget} error={tried && !value ? 'Enter an amount above zero.' : null} />
      <Card rows>
        <Field label="Name" error={tried && !name.trim() ? 'Give the goal a name.' : null}>{(f) => <TextInput id={f} value={name} maxLength={60} placeholder="Emergency fund" onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Already saved" error={tried && start === null ? "This amount isn't valid." : null}>{(f) => <TextInput id={f} inputMode="decimal" value={starting} placeholder="0" onChange={(e) => setStarting(e.target.value.replace(/[^\d.,]/g, ''))} />}</Field>
        <Field label="Target date">{(f) => <TextInput id={f} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      </Card>
      <h3 className="mt-5 mb-2 px-1 text-xs text-ink-2">Colour</h3>
      <div role="group" aria-label="Colour" className="grid grid-cols-5 gap-1">
        {COLORS.map((c) => (
          <button key={c} type="button" aria-label={c} aria-pressed={c === color} onClick={() => setColor(c)} className="press grid h-12 place-items-center rounded-2xl">
            <span className={cx('size-7 rounded-full', c === color && 'outline-2 outline-offset-3 outline-ink')} style={{ background: hue(c) }} />
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function ContributionSheet({ goalId, out, onClose }: { goalId: string; out?: boolean; onClose: () => void }) {
  const { data, today, m, toast } = useApp();
  const run = useRunOnce();
  const goal = data.goals.find((g) => g.id === goalId);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [record, setRecord] = useState(true);
  const [tried, setTried] = useState(false);
  if (!goal) return null;
  const saved = goalSaved(data, goal);
  const value = parseAmount(amount);
  const error = !value ? 'Enter an amount above zero.' : out && value > saved ? `You've only saved ${m(saved)}.` : null;
  const save = async () => {
    setTried(true);
    if (error || !value) return;
    if (await run(async () => { await addContribution(goal, out ? -value : value, date || today, record); return true; })) {
      onClose();
      toast(out ? `${m(value)} taken out of ${goal.name}` : `${m(value)} added to ${goal.name}`);
    }
  };
  return (
    <Sheet title={out ? 'Take out' : 'Add to goal'} onClose={onClose} onSubmit={save} submitLabel="Save">
      <AmountInput autoFocus label={goal.name} value={amount} onChange={setAmount} error={tried ? error : null} />
      <Card rows>
        <Field label="Date">{(f) => <TextInput id={f} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        {!out && <Switch label="Add to Savings spending" sub="Takes it off this month's available balance" checked={record} onChange={setRecord} />}
      </Card>
      <p className="mt-2 px-4 text-xs text-ink-3">This is a record only. No money moves.</p>
    </Sheet>
  );
}
