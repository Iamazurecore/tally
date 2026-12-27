import { parts, todayISO } from '../lib/dates';
import { nextOccurrence } from '../lib/bills';
import { monthBudgetId } from '../lib/budget';
import { DEFAULT_CATEGORIES, LOCKED_IDS, mergeSettings, OTHER_ID, OTHER_INCOME_ID, SAVINGS_ID } from '../lib/defaults';
import { mergeAllocations } from '../lib/backup';
import type { Allocation, Bill, Budget, Carryover, Category, Contribution, Goal, ISODate, PeriodKey, Settings, Snapshot, Transaction } from '../lib/types';
import { db } from './db';

export const newId = () =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

type Draft<T> = Omit<T, 'id' | 'createdAt'> & { id?: string };
export type Undo = () => Promise<unknown>;

/* ---------- transactions ---------- */

export async function saveTransaction(d: Draft<Transaction>): Promise<string> {
  return db.transaction('rw', db.transactions, db.payments, db.contributions, async () => {
    const old = d.id ? await db.transactions.get(d.id) : undefined;
    // Never bring back something that was deleted while its form was open.
    if (d.id && !old) throw new Error('This entry was already deleted.');
    const t: Transaction = { ...d, id: d.id ?? newId(), createdAt: old?.createdAt ?? Date.now() };
    await db.transactions.put(t);
    // Keep the bill payment or goal entry this came from in step.
    if (old) {
      await db.payments.where('txId').equals(t.id).modify({ amount: t.amount, paidDate: t.date });
      await db.contributions.where('txId').equals(t.id).modify({ amount: t.amount, date: t.date });
    }
    return t.id;
  });
}

export async function deleteTransaction(id: string): Promise<Undo> {
  return db.transaction('rw', db.transactions, db.payments, db.contributions, async () => {
    const t = await db.transactions.get(id);
    const payments = await db.payments.where('txId').equals(id).toArray();
    const contributions = await db.contributions.where('txId').equals(id).toArray();
    await db.transactions.delete(id);
    await db.payments.where('txId').equals(id).modify({ txId: null });
    await db.contributions.where('txId').equals(id).modify({ txId: null });
    return () => db.transaction('rw', db.transactions, db.payments, db.contributions, async () => {
      if (t) await db.transactions.put(t);
      for (const p of payments) await db.payments.update(p.id, { txId: id });
      for (const c of contributions) await db.contributions.update(c.id, { txId: id });
    });
  });
}

/* ---------- budgets ---------- */

export async function setAllocation(p: PeriodKey, categoryId: string, amount: number | null, carryover: Carryover) {
  await db.transaction('rw', db.budgets, async () => {
    const id = monthBudgetId(p);
    const b: Budget = (await db.budgets.get(id)) ?? { id, kind: 'month', period: p, carryover, allocations: [] };
    await db.budgets.put({ ...b, allocations: replaceAllocation(b.allocations, categoryId, amount) });
  });
}

export async function setCustomAllocation(budgetId: string, categoryId: string, amount: number | null) {
  await db.budgets.where('id').equals(budgetId).modify((b) => {
    b.allocations = replaceAllocation(b.allocations, categoryId, amount);
  });
}

function replaceAllocation(list: Allocation[], categoryId: string, amount: number | null) {
  if (amount === null) return list.filter((a) => a.categoryId !== categoryId);
  return list.some((a) => a.categoryId === categoryId)
    ? list.map((a) => (a.categoryId === categoryId ? { categoryId, amount } : a))
    : [...list, { categoryId, amount }];
}

export async function copyBudget(from: PeriodKey, to: PeriodKey) {
  const b = await db.budgets.get(monthBudgetId(from));
  if (b) await db.budgets.put({ ...b, id: monthBudgetId(to), period: to });
}

export const setCarryover = (p: PeriodKey, carryover: Carryover) => db.budgets.update(monthBudgetId(p), { carryover });

export async function saveCustomBudget(d: Omit<Budget, 'id' | 'kind' | 'allocations'> & { id?: string }) {
  const old = d.id ? await db.budgets.get(d.id) : undefined;
  const id = d.id ?? newId();
  await db.budgets.put({ ...d, id, kind: 'custom', allocations: old?.allocations ?? [] });
  return id;
}

export const deleteBudget = (id: string) => db.budgets.delete(id);

/* ---------- bills ---------- */

export async function saveBill(d: Omit<Draft<Bill>, 'anchorDay'>): Promise<string> {
  const old = d.id ? await db.bills.get(d.id) : undefined;
  if (d.id && !old) throw new Error('This bill was already deleted.');
  const id = d.id ?? newId();
  // Only a new due date changes the anchor. Renaming a bill in February keeps it on the 31st.
  const anchorDay = old && old.nextDue === d.nextDue ? old.anchorDay : parts(d.nextDue)[2];
  await db.bills.put({ ...d, id, anchorDay, createdAt: old?.createdAt ?? Date.now() });
  return id;
}

export async function deleteBill(id: string) {
  await db.transaction('rw', db.bills, db.payments, async () => {
    await db.bills.delete(id);
    await db.payments.where('billId').equals(id).delete();
  });
}

/** `due` is the date the person saw. If the bill has moved on since, it is already paid and nothing happens. */
export async function markPaid(billId: string, due: ISODate, opts: { paidDate?: ISODate; record?: boolean } = {}): Promise<Undo | undefined> {
  const paidDate = opts.paidDate ?? todayISO();
  return db.transaction('rw', db.bills, db.payments, db.transactions, async () => {
    const b = await db.bills.get(billId);
    if (!b) throw new Error('This bill no longer exists.');
    if (b.nextDue !== due) return undefined;
    const txId = opts.record === false ? null : newId();
    const now = Date.now();
    if (txId) {
      await db.transactions.add({ id: txId, type: 'expense', amount: b.amount, title: b.name, categoryId: b.categoryId, date: paidDate, method: 'card', notes: '', createdAt: now });
    }
    const id = newId();
    await db.payments.add({ id, billId, dueDate: b.nextDue, paidDate, amount: b.amount, txId, createdAt: now });
    await db.bills.update(billId, { nextDue: nextOccurrence(b, b.nextDue) });
    return () => markUnpaid(id);
  });
}

/** Removes a payment and its expense. The latest payment also moves the bill back to that due date. */
export async function markUnpaid(paymentId: string) {
  await db.transaction('rw', db.bills, db.payments, db.transactions, async () => {
    const p = await db.payments.get(paymentId);
    if (!p) return;
    const all = await db.payments.where('billId').equals(p.billId).toArray();
    const latest = all.every((o) => o.id === p.id || o.dueDate < p.dueDate);
    await db.payments.delete(p.id);
    if (p.txId) await db.transactions.delete(p.txId);
    if (latest) await db.bills.update(p.billId, { nextDue: p.dueDate });
  });
}

export async function skipBill(id: string): Promise<Undo> {
  const b = await db.bills.get(id);
  if (!b) throw new Error('This bill no longer exists.');
  await db.bills.update(id, { nextDue: nextOccurrence(b, b.nextDue) });
  return () => db.bills.update(id, { nextDue: b.nextDue });
}

/* ---------- goals ---------- */

export async function saveGoal(d: Draft<Goal>): Promise<string> {
  const old = d.id ? await db.goals.get(d.id) : undefined;
  if (d.id && !old) throw new Error('This goal was already deleted.');
  const id = d.id ?? newId();
  await db.goals.put({ ...d, id, createdAt: old?.createdAt ?? Date.now() });
  return id;
}

export async function deleteGoal(id: string) {
  await db.transaction('rw', db.goals, db.contributions, async () => {
    await db.goals.delete(id);
    await db.contributions.where('goalId').equals(id).delete();
  });
}

export async function addContribution(goal: Goal, amount: number, date: ISODate, record: boolean) {
  await db.transaction('rw', db.contributions, db.transactions, async () => {
    const now = Date.now();
    const txId = record && amount > 0 ? newId() : null;
    if (txId) {
      await db.transactions.add({ id: txId, type: 'expense', amount, title: goal.name, categoryId: SAVINGS_ID, date, method: 'other', notes: '', createdAt: now });
    }
    const c: Contribution = { id: newId(), goalId: goal.id, amount, date, txId, createdAt: now };
    await db.contributions.add(c);
  });
}

export async function deleteContribution(id: string): Promise<Undo> {
  return db.transaction('rw', db.contributions, db.transactions, async () => {
    const c = await db.contributions.get(id);
    const t = c?.txId ? await db.transactions.get(c.txId) : undefined;
    await db.contributions.delete(id);
    if (t) await db.transactions.delete(t.id);
    return () => db.transaction('rw', db.contributions, db.transactions, async () => {
      if (c) await db.contributions.put(c);
      if (t) await db.transactions.put(t);
    });
  });
}

/* ---------- categories ---------- */

export async function saveCategory(d: Omit<Category, 'id' | 'order'> & { id?: string }): Promise<string> {
  const old = d.id ? await db.categories.get(d.id) : undefined;
  const id = d.id ?? newId();
  const last = (await db.categories.toArray()).reduce((n, c) => Math.max(n, c.order), 0);
  await db.categories.put({ ...old, ...d, id, order: old?.order ?? last + 1 });
  return id;
}

/** Everything filed under the category moves to "Other". */
export async function deleteCategory(id: string) {
  if (LOCKED_IDS.has(id)) throw new Error("This category can't be deleted.");
  await db.transaction('rw', db.categories, db.transactions, db.budgets, db.bills, async () => {
    const c = await db.categories.get(id);
    if (!c) return;
    const to = c.type === 'income' ? OTHER_INCOME_ID : OTHER_ID;
    await db.transactions.where('categoryId').equals(id).modify({ categoryId: to });
    await db.bills.filter((b) => b.categoryId === id).modify({ categoryId: to });
    await db.budgets.toCollection().modify((b) => {
      b.allocations = mergeAllocations(b.allocations.map((a) => (a.categoryId === id ? { ...a, categoryId: to } : a)));
    });
    await db.categories.delete(id);
  });
}

/* ---------- settings and data ---------- */

export async function saveSettings(patch: Partial<Settings>) {
  await db.transaction('rw', db.settings, async () => {
    const cur = mergeSettings((await db.settings.get('app'))?.value);
    await db.settings.put({ id: 'app', value: mergeSettings({ ...cur, ...patch }) });
  });
}

export async function saveNotifications(patch: Partial<Settings['notifications']>) {
  await db.transaction('rw', db.settings, async () => {
    const cur = mergeSettings((await db.settings.get('app'))?.value);
    await db.settings.put({ id: 'app', value: { ...cur, notifications: { ...cur.notifications, ...patch } } });
  });
}

/** One transaction: either all of it lands or none of it does. */
export async function importSnapshot(s: Snapshot, mode: 'merge' | 'replace') {
  await db.transaction('rw', db.tables, async () => {
    if (mode === 'replace') await Promise.all(db.tables.map((t) => t.clear()));
    await db.categories.bulkPut(s.categories);
    await db.transactions.bulkPut(s.transactions);
    await db.budgets.bulkPut(s.budgets);
    await db.bills.bulkPut(s.bills);
    await db.payments.bulkPut(s.payments);
    await db.goals.bulkPut(s.goals);
    await db.contributions.bulkPut(s.contributions);
    // Permission belongs to a device, so a restored backup never switches notifications on.
    if (mode === 'replace') await db.settings.put({ id: 'app', value: { ...s.settings, notifications: { ...s.settings.notifications, enabled: false } } });
  });
}

export async function importTransactions(transactions: Transaction[], categories: Category[]) {
  await db.transaction('rw', db.transactions, db.categories, async () => {
    await db.categories.bulkPut(categories);
    await db.transactions.bulkPut(transactions);
  });
}

export async function resetAll() {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    await db.categories.bulkAdd(DEFAULT_CATEGORIES);
  });
}
