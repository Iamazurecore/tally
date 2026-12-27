import { CalendarClock, Pencil, Plus, SkipForward, Trash2 } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { deleteBill, markUnpaid, skipBill } from '../db/actions';
import { sum } from '../lib/budget';
import { frequencyLabel, monthlyEquivalent, occurrences } from '../lib/bills';
import { addDays, fmtFull, fmtShort, periodOf, periodRange, relativeDue } from '../lib/dates';
import { BillRow } from '../components/blocks';
import { CatIcon } from '../components/icons';
import { Confirm } from '../components/Sheet';
import { Button, Card, Empty, IconButton, Page, Row, Section, TextButton } from '../components/ui';
import { useApp, useRunTap } from '../state/app';
import { REMINDERS } from '../sheets/BillSheets';

export function Bills() {
  const { data, today, m, open, toast } = useApp();
  const run = useRunTap('unpay');
  const { bills, payments, settings } = data;
  const { start, end } = periodRange(periodOf(today, settings.startDay), settings.startDay);
  const left = sum(bills, (b) => occurrences(b, b.nextDue < start ? b.nextDue : start, end).length * b.amount);
  const paid = payments.filter((p) => p.paidDate >= start && p.paidDate <= end).sort((a, b) => b.createdAt - a.createdAt);
  const monthly = sum(bills, monthlyEquivalent);
  const soon = addDays(today, 30);
  const groups = [
    ['Overdue', bills.filter((b) => b.nextDue < today)], ['Due today', bills.filter((b) => b.nextDue === today)],
    ['Next 30 days', bills.filter((b) => b.nextDue > today && b.nextDue <= soon)], ['Later', bills.filter((b) => b.nextDue > soon)],
  ] as const;
  const add = () => open({ kind: 'bill' });
  return (
    <Page title="Bills" action={<IconButton icon={Plus} label="Add bill" onClick={add} />}>
      {bills.length ? (
        <>
          <Card>
            <p className="text-ink-2">Still to pay this month</p>
            <p className="figure mt-1 text-[2.5rem]">{m(left)}</p>
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">
              <div><p className="text-xs text-ink-3">Paid so far</p><p className="num mt-0.5 font-medium">{m(sum(paid, (p) => p.amount))}</p></div>
              <div><p className="text-xs text-ink-3">Average a month</p><p className="num mt-0.5 font-medium">{m(monthly)}</p></div>
            </div>
          </Card>
          {groups.map(([title, list]) => list.length > 0 && <Section key={title} title={title}><Card rows>{list.map((b) => <BillRow key={b.id} bill={b} />)}</Card></Section>)}
          {paid.length > 0 && (
            <Section title="Paid this month"><Card rows>{paid.map((p) => {
              const b = bills.find((x) => x.id === p.billId);
              return b && (
                <div key={p.id} className="flex min-h-14 items-center gap-3 py-2">
                  <span className="min-w-0 flex-1"><span className="block truncate">{b.name}</span><span className="num block text-xs text-ink-3">{m(p.amount)} on {fmtShort(p.paidDate)}</span></span>
                  <TextButton className="my-0" aria-label={`Mark ${b.name} as unpaid`} onClick={async () => { if (await run(async () => { await markUnpaid(p.id); return true; })) toast(`${b.name} marked as unpaid`); }}>Mark unpaid</TextButton>
                </div>
              );
            })}</Card></Section>
          )}
        </>
      ) : <Empty icon={CalendarClock} title="No bills yet" text="Add rent, your phone, subscriptions and anything else that repeats." action={<Button onClick={add}>Add a bill</Button>} />}
    </Page>
  );
}

export function BillDetail() {
  const { id } = useParams();
  const { data, today, m, cat, open, toast } = useApp();
  const run = useRunTap('unpay');
  const runSkip = useRunTap('skip');
  const runDelete = useRunTap('delete');
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const b = data.bills.find((x) => x.id === id);
  if (!b) return <Navigate to="/bills" replace />;
  const history = data.payments.filter((p) => p.billId === b.id).sort((x, y) => y.dueDate.localeCompare(x.dueDate));
  const skip = async () => { const undo = await runSkip(() => skipBill(b.id)); if (undo) toast('Moved to the next due date', undo); };
  return (
    <Page title={b.name} back="/bills" action={<IconButton icon={Pencil} label="Edit bill" onClick={() => open({ kind: 'bill', id: b.id })} />}>
      <div className="flex flex-col items-center pt-2 pb-6 text-center">
        <CatIcon cat={cat(b.categoryId)} size={64} />
        <p className="figure mt-4 text-[2.75rem]">{m(b.amount)}</p>
        <p className={`mt-1 ${b.nextDue < today ? 'text-over' : 'text-ink-2'}`}>{relativeDue(b.nextDue, today)}</p>
      </div>
      <Button className="w-full" onClick={() => open({ kind: 'pay', id: b.id })}>Mark as paid</Button>
      <Card rows className="mt-3">
        <Row label="Next due" value={fmtFull(b.nextDue)} />
        <Row label="Repeats" value={frequencyLabel(b)} />
        <Row label="Average a month" value={m(monthlyEquivalent(b))} />
        <Row label="Category" value={cat(b.categoryId).name} />
        <Row label="Reminder" value={REMINDERS.find((r) => r.value === String(b.reminder))?.label ?? `${b.reminder} days before`} />
        <Row label="Total paid" value={m(sum(history, (p) => p.amount))} />
        {b.notes && <Row label="Notes" value={<span className="break-words whitespace-pre-wrap">{b.notes}</span>} />}
      </Card>
      {history.length > 0 && (
        <Section title="Payment history"><Card rows>{history.map((p, i) => (
          <div key={p.id} className="flex min-h-14 items-center gap-3 py-2">
            <span className="min-w-0 flex-1"><span className="num block">{m(p.amount)}</span><span className="block text-xs text-ink-3">Paid {fmtFull(p.paidDate)} · due {fmtShort(p.dueDate)}</span></span>
            <TextButton className="my-0" onClick={() => void run(() => markUnpaid(p.id))}>{i === 0 ? 'Mark unpaid' : 'Remove'}</TextButton>
          </div>
        ))}</Card></Section>
      )}
      <div className="mt-7 grid grid-cols-2 gap-2.5">
        <Button variant="quiet" icon={SkipForward} onClick={skip}>Skip this one</Button>
        <Button variant="danger" icon={Trash2} onClick={() => setConfirming(true)}>Delete</Button>
      </div>
      <AnimatePresence>{confirming && <Confirm title={`Delete ${b.name}?`} text="The bill and its payment history are removed. Expenses already recorded stay." action="Delete" onClose={() => setConfirming(false)}
        onConfirm={() => { setConfirming(false); navigate('/bills', { replace: true }); void runDelete(() => deleteBill(b.id)); }} />}</AnimatePresence>
    </Page>
  );
}
