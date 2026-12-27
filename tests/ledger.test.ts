import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import * as a from '../src/db/actions';
import { db, loadSnapshot } from '../src/db/db';
import { summarise } from '../src/lib/budget';
import { alreadyRecorded } from '../src/lib/bills';

/** Small seeded generator, so a failure can be repeated. */
const random = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

it('balance matches a separate ledger after every one of 1,200 random changes', async () => {
  for (let seed = 1; seed <= 4; seed++) {
    await a.resetAll();
    const rnd = random(seed);
    const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)];
    const book = new Map<string, number>(); // transaction id -> signed amount, kept without the app's own sums
    let undo: { run: a.Undo; id: string; amount: number } | null = null;
    const bill = await a.saveBill({ name: 'Rent', amount: 1600, categoryId: 'housing', frequency: 'monthly', every: 1, unit: 'month', nextDue: '2026-12-01', reminder: 'off', notes: '' });
    const goalId = await a.saveGoal({ name: 'Trip', target: 90000, starting: 0, targetDate: null, color: 'sage' });
    const paidDate = '2026-12-15';
    const track = async () => { for (const t of await db.transactions.toArray()) if (!book.has(t.id)) book.set(t.id, t.type === 'income' ? t.amount : -t.amount); };

    for (let i = 0; i < 300; i++) {
      const amount = 1 + Math.floor(rnd() * 90000);
      const type = rnd() < 0.4 ? 'income' as const : 'expense' as const;
      const draft = { type, amount, title: 'x', categoryId: type === 'income' ? 'inc-salary' : 'food', date: '2026-12-10', notes: '' };
      const id = pick([...book.keys()]);
      const op = Math.floor(rnd() * 8);
      if (op <= 1) book.set(await a.saveTransaction(draft), type === 'income' ? amount : -amount);
      else if (op === 2 && id) { await a.saveTransaction({ ...draft, id }); book.set(id, type === 'income' ? amount : -amount); }
      else if (op === 3 && id) { undo = { run: await a.deleteTransaction(id), id, amount: book.get(id)! }; book.delete(id); }
      else if (op === 4 && undo) { await undo.run(); book.set(undo.id, undo.amount); undo = null; }
      else if (op === 5) { const due = (await db.bills.get(bill))!.nextDue; await a.markPaid(bill, due, { paidDate }); expect(await a.markPaid(bill, due, { paidDate })).toBeUndefined(); await track(); }
      else if (op === 6) { const p = pick(await db.payments.toArray()); if (p) { await a.markUnpaid(p.id); if (p.txId) book.delete(p.txId); if (undo?.id === p.txId) undo = null; } }
      else if (op === 7) { await a.addContribution((await db.goals.get(goalId))!, amount, '2026-12-11', true); await track(); }
      const s = summarise(await loadSnapshot(), '2026-12');
      const want = [...book.values()].reduce((n, v) => n + v, 0);
      expect({ seed, i, op, balance: s.available, count: s.txs.length }).toEqual({ seed, i, op, balance: want, count: book.size });
      expect(s.byCategory.reduce((n, c) => n + c.spent, 0)).toBe(s.spent);
    }
  }
}, 60_000);

it('refuses to save an entry that was already deleted', async () => {
  await a.resetAll();
  const draft = { type: 'expense' as const, amount: 1600, title: 'Claude', categoryId: 'subscriptions', date: '2026-12-27', notes: '' };
  const id = await a.saveTransaction(draft);
  await a.deleteTransaction(id);
  await expect(a.saveTransaction({ ...draft, id })).rejects.toThrow(/already deleted/);
  expect(await db.transactions.count()).toBe(0);
});

it('spots an expense typed in by hand for a bill, but not one the bill created', async () => {
  await a.resetAll();
  const id = await a.saveBill({ name: 'Claude Subscription', amount: 1600, categoryId: 'subscriptions', frequency: 'monthly', every: 1, unit: 'month', nextDue: '2026-12-27', reminder: 'off', notes: '' });
  const find = async () => { const s = await loadSnapshot(); return alreadyRecorded(s.bills[0], s.transactions, s.payments, '2026-12-27')?.title; };
  expect(await find()).toBeUndefined();
  await a.markPaid(id, '2026-12-27', { paidDate: '2026-12-27' });
  expect(await find()).toBeUndefined();
  await a.saveTransaction({ type: 'expense', amount: 1600, title: 'claude subscription ', categoryId: 'subscriptions', date: '2026-12-26', notes: '' });
  expect(await find()).toBe('claude subscription ');
});
