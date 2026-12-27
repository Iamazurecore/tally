import type { Category, Settings } from './types';

/** Muted pastels. Values resolve per theme in index.css. */
export const COLORS = ['sage', 'butter', 'peri', 'rose', 'clay', 'mist', 'lilac', 'moss', 'sand', 'ash'] as const;

export const SAVINGS_ID = 'savings';
export const OTHER_ID = 'other';
export const OTHER_INCOME_ID = 'inc-other';
/** Other records fall back to these, so they can be renamed but not deleted. */
export const LOCKED_IDS = new Set([SAVINGS_ID, OTHER_ID, OTHER_INCOME_ID]);

const expense: [string, string, string, string][] = [
  ['food', 'Food & Groceries', 'shopping-basket', 'rose'],
  ['restaurants', 'Restaurants & Takeaways', 'utensils', 'clay'],
  ['transport', 'Transport', 'train', 'butter'],
  ['housing', 'Rent & Housing', 'house', 'sage'],
  ['subscriptions', 'Subscriptions', 'repeat', 'peri'],
  ['shopping', 'Shopping & Clothing', 'shopping-bag', 'lilac'],
  ['utilities', 'Bills & Utilities', 'zap', 'sand'],
  ['health', 'Health', 'heart-pulse', 'moss'],
  ['education', 'Education', 'graduation-cap', 'sand'],
  ['entertainment', 'Entertainment', 'ticket', 'peri'],
  ['personal', 'Personal Care', 'user', 'clay'],
  [SAVINGS_ID, 'Savings', 'piggy-bank', 'mist'],
  [OTHER_ID, 'Other', 'circle-ellipsis', 'ash'],
];
const income: [string, string, string, string][] = [
  ['inc-salary', 'Salary', 'briefcase', 'sage'],
  ['inc-freelance', 'Freelance', 'laptop', 'butter'],
  ['inc-gift', 'Gift', 'gift', 'rose'],
  ['inc-refund', 'Refund', 'undo', 'mist'],
  [OTHER_INCOME_ID, 'Other income', 'circle-ellipsis', 'ash'],
];

export const DEFAULT_CATEGORIES: Category[] = [
  ...expense.map(([id, name, icon, color], order): Category => ({
    id, type: 'expense', name, icon, color, order, ...(id === SAVINGS_ID ? { savings: true } : {}),
  })),
  ...income.map(([id, name, icon, color], order): Category => ({ id, type: 'income', name, icon, color, order })),
];

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  currency: 'GBP',
  theme: 'dark',
  startDay: 1,
  rollBalance: false,
  defaultCarryover: 'none',
  warnAt: 80,
  notifications: {
    enabled: false, enabledOn: null,
    upcoming: true, dueToday: true, overdue: true, monthly: false, weekly: false,
    leadDays: 3, time: '09:00', overdueEvery: 'daily', weeklyDay: 0,
    quiet: true, quietStart: '22:00', quietEnd: '08:00', showAmounts: false,
  },
  lastBackupAt: null,
  installDismissed: false,
};

export const mergeSettings = (s?: Partial<Settings> | null): Settings => ({
  ...DEFAULT_SETTINGS, ...s,
  notifications: { ...DEFAULT_SETTINGS.notifications, ...s?.notifications },
});
