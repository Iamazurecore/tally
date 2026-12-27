import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import * as a from '../src/db/actions';
import { db, loadSnapshot } from '../src/db/db';
import { runNotifier } from '../src/db/notifier';
import { fromJSON, toJSON } from '../src/lib/backup';

const expense = (x = {}) => a.saveTransaction({ type: 'expense', amount: 1000, title: 'Lunch', categoryId: 'food', date: '2026-12-10', method: 'card', notes: '', ...x });
const rent = () => a.saveBill({ name: 'Rent', amount: 15000, categoryId: 'housing', frequency: 'monthly', every: 1, unit: 'month', nextDue: '2027-01-31', reminder: 'default', notes: '' });

beforeEach(() => a.resetAll());

describe('stored data', () => {
  it('starts empty with the 13 expense categories', async () => {
    const s = await loadSnapshot();
    expect(s.categories.filter((c) => c.type === 'expense')).toHaveLength(13);
    expect(s.transactions).toEqual([]);
  });
  it('edits, deletes and restores a transaction', async () => {
    const id = await expense();
    await expense({ id, amount: 2500 });
    expect((await loadSnapshot()).transactions).toMatchObject([{ id, amount: 2500 }]);
    const undo = await a.deleteTransaction(id);
    expect(await db.transactions.count()).toBe(0);
    await undo();
    expect(await db.transactions.count()).toBe(1);
  });
  it('survives closing and reopening the database', async () => {
    await expense();
    db.close();
    await db.open();
    expect(await db.transactions.count()).toBe(1);
  });
  it('pays a bill, records it, moves on and reverses all of it', async () => {
    const id = await rent();
    await a.markPaid(id, '2027-01-31', { paidDate: '2027-01-30' });
    let s = await loadSnapshot();
    expect(s.bills[0].nextDue).toBe('2027-02-28');
    expect(s.transactions).toMatchObject([{ title: 'Rent', amount: 15000, date: '2027-01-30' }]);
    await a.markPaid(id, '2027-02-28');
    s = await loadSnapshot();
    expect(s.bills[0].nextDue).toBe('2027-03-31');
    const latest = s.payments.find((p) => p.dueDate === '2027-02-28')!;
    await a.markUnpaid(latest.id);
    s = await loadSnapshot();
    expect(s.bills[0].nextDue).toBe('2027-02-28');
    expect(s.transactions).toHaveLength(1);
    await a.saveTransaction({ ...s.transactions[0], amount: 16000 });
    expect((await loadSnapshot()).payments[0].amount).toBe(16000);
  });
  it('keeps the month-end anchor when only the name changes', async () => {
    const id = await rent();
    await a.markPaid(id, '2027-01-31');
    const b = (await db.bills.get(id))!;
    await a.saveBill({ ...b, name: 'Flat rent' });
    expect((await db.bills.get(id))!.anchorDay).toBe(31);
  });
  it('links goal contributions to savings', async () => {
    const id = await a.saveGoal({ name: 'Laptop', target: 100000, starting: 0, targetDate: null, color: 'sage' });
    const goal = (await db.goals.get(id))!;
    await a.addContribution(goal, 5000, '2026-12-01', true);
    const s = await loadSnapshot();
    expect(s.transactions).toMatchObject([{ categoryId: 'savings', amount: 5000 }]);
    const undo = await a.deleteContribution(s.contributions[0].id);
    expect(await db.transactions.count()).toBe(0);
    await undo();
    expect(await db.transactions.count()).toBe(1);
  });
  it('moves records to Other when a category goes', async () => {
    await expense();
    await a.setAllocation('2026-12', 'food', 5000, 'none');
    await a.setAllocation('2026-12', 'other', 1000, 'none');
    await a.deleteCategory('food');
    const s = await loadSnapshot();
    expect(s.transactions[0].categoryId).toBe('other');
    expect(s.budgets[0].allocations).toEqual([{ categoryId: 'other', amount: 6000 }]);
    await expect(a.deleteCategory('other')).rejects.toThrow();
  });
  it('restores a backup and leaves notifications off', async () => {
    await expense();
    await a.saveNotifications({ enabled: true });
    await a.saveSettings({ currency: 'EUR' });
    const file = toJSON(await loadSnapshot());
    await a.resetAll();
    await a.importSnapshot(fromJSON(file), 'replace');
    const s = await loadSnapshot();
    expect(s.transactions).toHaveLength(1);
    expect(s.settings).toMatchObject({ currency: 'EUR', notifications: { enabled: false } });
  });
  it('shows each notice once', async () => {
    await rent();
    await a.saveNotifications({ enabled: true, enabledOn: '2026-12-01' });
    const shown: string[] = [];
    const reg = { scope: 'https://x.test/app/', showNotification: async (t: string) => void shown.push(t) } as unknown as ServiceWorkerRegistration;
    const now = new Date('2027-01-31T10:00');
    await Promise.all([runNotifier(reg, now), runNotifier(reg, now)]);
    await runNotifier(reg, now);
    expect(shown).toEqual(['Rent is due today']);
  });
});
