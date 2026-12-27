import { Minus, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { deleteContribution, deleteGoal } from '../db/actions';
import { sum } from '../lib/budget';
import { fmtDay, fmtFull } from '../lib/dates';
import { percent } from '../lib/money';
import { goalPace, goalSaved } from '../lib/reports';
import type { Goal } from '../lib/types';
import { hue } from '../components/icons';
import { Confirm } from '../components/Sheet';
import { Button, Card, Empty, IconButton, Note, Page, Progress, Row, Section, TextButton } from '../components/ui';
import { useApp, useRunTap } from '../state/app';

function useGoal(g: Goal) {
  const { data, today, m } = useApp();
  const saved = goalSaved(data, g);
  const pace = goalPace(saved, g.target, g.targetDate, today);
  const status = saved >= g.target ? 'Reached' : pace ? `${m(pace, { whole: true })} a month to get there on time` : g.targetDate && g.targetDate <= today ? 'The target date has passed' : null;
  return { saved, ratio: saved / g.target, status };
}

function GoalCard({ goal: g }: { goal: Goal }) {
  const { m } = useApp();
  const { saved, ratio, status } = useGoal(g);
  return (
    <Link to={`/goals/${g.id}`} className="press block rounded-card bg-surface p-4">
      <span className="flex items-baseline justify-between gap-3"><span className="truncate font-semibold">{g.name}</span><span className="num shrink-0 text-ink-2">{percent(ratio)}</span></span>
      <span className="my-3.5 block"><Progress ratio={ratio} height={14} color={hue(g.color)} label={`${g.name} progress`} /></span>
      <span className="grid grid-cols-3 gap-3">
        {[['Saved', m(saved, { whole: true })], ['Target', m(g.target, { whole: true })], ['By', g.targetDate ? fmtFull(g.targetDate) : 'No date']].map(([l, v]) => (
          <span key={l} className="min-w-0"><span className="block text-xs text-ink-3">{l}</span><span className="num block text-xs font-medium">{v}</span></span>
        ))}
      </span>
      {status && <span className="num mt-3 block border-t border-line pt-3 text-xs text-ink-2">{status}</span>}
    </Link>
  );
}

export function Goals() {
  const { data, m, open } = useApp();
  const add = () => open({ kind: 'goal' });
  return (
    <Page title="Savings goals" back="/" action={<IconButton icon={Plus} label="Add goal" onClick={add} />}>
      {data.goals.length ? (
        <>
          <p className="-mt-2 mb-4 text-ink-2">{m(sum(data.goals, (g) => goalSaved(data, g)))} saved across {data.goals.length} {data.goals.length === 1 ? 'goal' : 'goals'}</p>
          <div className="grid gap-3 wide:grid-cols-2">{data.goals.map((g) => <GoalCard key={g.id} goal={g} />)}</div>
        </>
      ) : <Empty icon={Target} title="Save for something" text="An emergency fund, a laptop, a holiday. Record what you put aside and see how close you are." action={<Button onClick={add}>Add a goal</Button>} />}
    </Page>
  );
}

function Detail({ goal: g }: { goal: Goal }) {
  const { data, today, m, open, toast } = useApp();
  const run = useRunTap('goal-entry');
  const runDelete = useRunTap('delete');
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const { saved, ratio, status } = useGoal(g);
  const history = data.contributions.filter((c) => c.goalId === g.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  return (
    <Page title={g.name} back="/goals" action={<IconButton icon={Pencil} label="Edit goal" onClick={() => open({ kind: 'goal', id: g.id })} />}>
      <Card>
        <p className="figure text-[2.75rem]">{m(saved)}</p>
        <p className="num mt-1 text-ink-2">of {m(g.target)} · {percent(ratio)}</p>
        <div className="mt-5"><Progress ratio={ratio} height={18} color={hue(g.color)} label="Progress" /></div>
      </Card>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Button variant="quiet" icon={Minus} disabled={saved <= 0} onClick={() => open({ kind: 'contribution', goalId: g.id, out: true })}>Take out</Button>
        <Button icon={Plus} onClick={() => open({ kind: 'contribution', goalId: g.id })}>Add</Button>
      </div>
      <Card rows className="mt-3">
        <Row label="Still to save" value={m(Math.max(0, g.target - saved))} />
        <Row label="Target date" value={g.targetDate ? fmtFull(g.targetDate) : 'None'} />
        {status && <Row label={status} />}
      </Card>
      <Note>Goals are a record only. No money moves.</Note>
      {(history.length > 0 || g.starting > 0) && (
        <Section title="History"><Card rows>
          {history.map((c) => (
            <div key={c.id} className="flex min-h-14 items-center gap-3 py-2">
              <span className="min-w-0 flex-1"><span className="num block">{m(c.amount, { sign: true })}</span><span className="block text-xs text-ink-3">{fmtDay(c.date, today)}{c.txId && ' · in expenses'}</span></span>
              <TextButton className="my-0" onClick={async () => { const undo = await run(() => deleteContribution(c.id)); if (undo) toast('Entry removed', undo); }}>Remove</TextButton>
            </div>
          ))}
          {g.starting > 0 && <Row label="Already saved" value={m(g.starting)} />}
        </Card></Section>
      )}
      <Button variant="danger" icon={Trash2} className="mt-7 w-full" onClick={() => setConfirming(true)}>Delete goal</Button>
      <AnimatePresence>{confirming && <Confirm title={`Delete ${g.name}?`} text="The goal and its history are removed. Savings already in your expenses stay." action="Delete" onClose={() => setConfirming(false)}
        onConfirm={() => { setConfirming(false); navigate('/goals', { replace: true }); void runDelete(() => deleteGoal(g.id)); }} />}</AnimatePresence>
    </Page>
  );
}

export function GoalDetail() {
  const { id } = useParams();
  const { data } = useApp();
  const g = data.goals.find((x) => x.id === id);
  return g ? <Detail goal={g} /> : <Navigate to="/goals" replace />;
}
