import { z } from 'zod';
import { isISODate } from './dates';
import { COLORS, DEFAULT_CATEGORIES, mergeSettings } from './defaults';
import { parseAmount } from './money';
import type { Category, Snapshot, Transaction } from './types';

const id = z.string().min(1).max(100);
const date = z.string().refine(isISODate, 'Invalid date');
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const amount = z.number().int().min(0).max(99_999_999_999);
const signed = z.number().int().min(-99_999_999_999).max(99_999_999_999);
const text = z.string().max(2000);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const at = z.number().default(0);
const carry = z.enum(['none', 'unspent', 'both']);
const type = z.enum(['income', 'expense']);
const color = z.enum(COLORS).catch('ash');

const settings = z.object({
  name: z.string().max(60), currency: z.string().regex(/^[A-Z]{3}$/), theme: z.enum(['dark', 'light', 'system']),
  startDay: z.number().int().min(1).max(28), rollBalance: z.boolean(), defaultCarryover: carry,
  warnAt: z.number().min(50).max(100),
  notifications: z.object({
    enabled: z.boolean(), enabledOn: date.nullable(), upcoming: z.boolean(), dueToday: z.boolean(), overdue: z.boolean(),
    monthly: z.boolean(), weekly: z.boolean(), leadDays: z.number().int().min(0).max(30), time,
    overdueEvery: z.enum(['once', 'daily', 'weekly']), weeklyDay: z.number().int().min(0).max(6),
    quiet: z.boolean(), quietStart: time, quietEnd: time, showAmounts: z.boolean(),
  }).partial(),
  lastBackupAt: z.number().nullable(), installDismissed: z.boolean(),
}).partial();

const backup = z.object({
  app: z.literal('tally'),
  version: z.literal(1),
  exportedAt: z.string(),
  data: z.object({
    categories: z.array(z.object({ id, type, name: z.string().min(1).max(60), icon: z.string().max(40), color, order: z.number(), savings: z.boolean().optional() })),
    transactions: z.array(z.object({
      id, type, amount, title: text, categoryId: id, date, method: z.enum(['card', 'cash', 'other']).optional(),
      notes: text.default(''), period: period.nullable().optional(), createdAt: at,
    })),
    budgets: z.array(z.object({
      id, kind: z.enum(['month', 'custom']), period: period.optional(), name: z.string().max(60).optional(),
      start: date.optional(), end: date.optional(), pot: amount.nullable().optional(), carryover: carry,
      allocations: z.array(z.object({ categoryId: id, amount })),
    }).refine((b) => (b.kind === 'month' ? !!b.period : !!b.start && !!b.end && b.start <= b.end), 'Budget dates are missing')),
    bills: z.array(z.object({
      id, name: z.string().min(1).max(80), amount, categoryId: id,
      frequency: z.enum(['weekly', 'monthly', 'quarterly', 'biannual', 'yearly', 'custom']),
      every: z.number().int().min(1).max(365), unit: z.enum(['day', 'week', 'month', 'year']), nextDue: date,
      anchorDay: z.number().int().min(1).max(31),
      reminder: z.union([z.literal('default'), z.literal('off'), z.number().int().min(0).max(30)]), notes: text.default(''), createdAt: at,
    })),
    payments: z.array(z.object({ id, billId: id, dueDate: date, paidDate: date, amount, txId: id.nullable().optional(), createdAt: at })),
    goals: z.array(z.object({ id, name: z.string().min(1).max(80), target: amount, starting: amount, targetDate: date.nullable(), color, createdAt: at })),
    contributions: z.array(z.object({ id, goalId: id, amount: signed, date, txId: id.nullable().optional(), createdAt: at })),
    settings,
  }),
});

export const toJSON = (data: Snapshot, now = new Date()) =>
  JSON.stringify({ app: 'tally', version: 1, exportedAt: now.toISOString(), data }, null, 2);

/** Throws an Error with a readable message when the file can't be used. */
export function fromJSON(raw: string): Snapshot {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("This file isn't valid JSON. Choose a backup exported from Tally.");
  }
  const r = backup.safeParse(json);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw new Error(issue.path[0] === 'app' || issue.path.length === 0
      ? "This isn't a Tally backup."
      : `This backup is damaged at ${issue.path.slice(1).join(' › ') || issue.path.join('')}. Nothing was changed.`);
  }
  const d = r.data.data;
  return repair({ ...d, settings: mergeSettings(d.settings as Partial<Snapshot['settings']>) });
}

/** Adds back categories the app relies on and points orphaned records at "Other". */
export function repair(s: Snapshot): Snapshot {
  const have = new Set(s.categories.map((c) => c.id));
  const categories = [...s.categories, ...DEFAULT_CATEGORIES.filter((c) => ['savings', 'other', 'inc-other'].includes(c.id) && !have.has(c.id))];
  const typeOf = new Map(categories.map((c) => [c.id, c.type]));
  const fix = (cid: string, t: 'income' | 'expense') => (typeOf.get(cid) === t ? cid : t === 'income' ? 'inc-other' : 'other');
  const bills = new Set(s.bills.map((b) => b.id));
  const goals = new Set(s.goals.map((g) => g.id));
  return {
    ...s, categories,
    transactions: s.transactions.map((t) => ({ ...t, categoryId: fix(t.categoryId, t.type) })),
    budgets: s.budgets.map((b) => ({ ...b, allocations: mergeAllocations(b.allocations.map((a) => ({ ...a, categoryId: fix(a.categoryId, 'expense') }))) })),
    bills: s.bills.map((b) => ({ ...b, categoryId: fix(b.categoryId, 'expense') })),
    payments: s.payments.filter((p) => bills.has(p.billId)),
    contributions: s.contributions.filter((c) => goals.has(c.goalId)),
  };
}

export function mergeAllocations(list: { categoryId: string; amount: number }[]) {
  const m = new Map<string, number>();
  for (const a of list) m.set(a.categoryId, (m.get(a.categoryId) ?? 0) + a.amount);
  return [...m].map(([categoryId, v]) => ({ categoryId, amount: v }));
}

/* ---------- CSV ---------- */

const HEADER = ['date', 'type', 'title', 'category', 'amount', 'payment_method', 'counts_towards', 'notes', 'id'];

/** Quotes a cell. A leading apostrophe stops spreadsheets running text such as "=1+1" as a formula. */
const cell = (v: string) => {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const uncell = (v: string) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);

export function toCSV(data: Pick<Snapshot, 'transactions' | 'categories'>) {
  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  const rows = [...data.transactions].sort((a, b) => a.date.localeCompare(b.date)).map((t) =>
    [t.date, t.type, t.title, names.get(t.categoryId) ?? '', (t.amount / 100).toFixed(2), t.method ?? '', t.period ?? '', t.notes, t.id].map(cell).join(','));
  // The byte order mark makes Excel read accents and currency symbols correctly.
  return `\uFEFF${HEADER.join(',')}\r\n${rows.join('\r\n')}${rows.length ? '\r\n' : ''}`;
}

export function parseCSV(raw: string): string[][] {
  const s = raw.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function fromCSV(raw: string, categories: Category[], newId: () => string) {
  const [head, ...rows] = parseCSV(raw);
  const col = new Map((head ?? []).map((h, i) => [h.trim().toLowerCase(), i]));
  for (const need of ['date', 'type', 'title', 'amount']) {
    if (!col.has(need)) throw new Error(`This CSV has no "${need}" column. Use a file exported from Tally.`);
  }
  const added: Category[] = [];
  const transactions: Transaction[] = [];
  rows.forEach((r, i) => {
    const get = (k: string) => uncell((r[col.get(k) ?? -1] ?? '').trim());
    const line = i + 2;
    const t = get('type').toLowerCase();
    const v = parseAmount(get('amount'));
    if (t !== 'income' && t !== 'expense') throw new Error(`Row ${line}: type must be income or expense. Nothing was imported.`);
    if (!isISODate(get('date'))) throw new Error(`Row ${line}: the date must look like 2026-01-31. Nothing was imported.`);
    if (v === null || v <= 0) throw new Error(`Row ${line}: the amount isn't a number above zero. Nothing was imported.`);
    const name = get('category').slice(0, 60);
    let cat = [...categories, ...added].find((c) => c.type === t && c.name.toLowerCase() === name.toLowerCase());
    if (!cat && name) {
      cat = { id: newId(), type: t, name, icon: 'tag', color: 'ash', order: 100 + added.length };
      added.push(cat);
    }
    const method = get('payment_method').toLowerCase();
    const p = get('counts_towards');
    transactions.push({
      id: get('id') || newId(), type: t, amount: v, title: get('title').slice(0, 2000) || (cat?.name ?? 'Untitled'),
      categoryId: cat?.id ?? (t === 'income' ? 'inc-other' : 'other'), date: get('date'), notes: get('notes').slice(0, 2000), createdAt: Date.now() + i,
      ...(t === 'expense' ? { method: method === 'cash' || method === 'other' ? method : 'card' } : { period: period.safeParse(p).success ? p : null }),
    });
  });
  return { transactions, categories: added };
}
