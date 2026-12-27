import Dexie, { type EntityTable } from 'dexie';
import { DEFAULT_CATEGORIES, mergeSettings } from '../lib/defaults';
import type { Bill, BillPayment, Budget, Category, Contribution, Goal, Settings, Snapshot, Transaction } from '../lib/types';

/**
 * Everything lives in this one IndexedDB database. The name is prefixed because sites on the
 * same github.io address share storage.
 */
export class TallyDB extends Dexie {
  categories!: EntityTable<Category, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  budgets!: EntityTable<Budget, 'id'>;
  bills!: EntityTable<Bill, 'id'>;
  payments!: EntityTable<BillPayment, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  contributions!: EntityTable<Contribution, 'id'>;
  /** Settings sit here rather than localStorage because the service worker has to read them. */
  settings!: EntityTable<{ id: 'app'; value: Partial<Settings> }, 'id'>;
  sent!: EntityTable<{ key: string; at: number }, 'key'>;

  constructor(name = 'tally:data') {
    // No in-memory query cache: a missed update would otherwise keep showing an old balance.
    super(name, { cache: 'disabled' });
    this.version(1).stores({
      categories: 'id, type',
      transactions: 'id, date, categoryId',
      budgets: 'id',
      bills: 'id, nextDue',
      payments: 'id, billId, txId',
      goals: 'id',
      contributions: 'id, goalId, txId',
      settings: 'id',
      sent: 'key, at',
    });
    this.on('populate', (tx) => tx.table('categories').bulkAdd(DEFAULT_CATEGORIES));
  }
}

export const db = new TallyDB();

export async function loadSnapshot(): Promise<Snapshot> {
  const [categories, transactions, budgets, bills, payments, goals, contributions, s] = await Promise.all([
    db.categories.toArray(), db.transactions.toArray(), db.budgets.toArray(), db.bills.toArray(),
    db.payments.toArray(), db.goals.toArray(), db.contributions.toArray(), db.settings.get('app'),
  ]);
  categories.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  transactions.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  bills.sort((a, b) => a.nextDue.localeCompare(b.nextDue) || a.name.localeCompare(b.name));
  goals.sort((a, b) => a.createdAt - b.createdAt);
  return { categories, transactions, budgets, bills, payments, goals, contributions, settings: mergeSettings(s?.value) };
}
