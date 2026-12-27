/** Calendar date, always local, always `YYYY-MM-DD`. */
export type ISODate = string;
/** Financial month key, `YYYY-MM`, named after the month it starts in. */
export type PeriodKey = string;
/** Money is stored as whole hundredths so sums never drift. */
export type Minor = number;

export type TxType = 'income' | 'expense';
export type PayMethod = 'card' | 'cash' | 'other';
export type Carryover = 'none' | 'unspent' | 'both';

export interface Category {
  id: string;
  type: TxType;
  name: string;
  icon: string;
  color: string;
  order: number;
  savings?: boolean;
}

export interface Transaction {
  id: string;
  type: TxType;
  amount: Minor;
  title: string;
  categoryId: string;
  date: ISODate;
  method?: PayMethod;
  notes: string;
  /** Income only: counts towards this month instead of the one its date falls in. */
  period?: PeriodKey | null;
  createdAt: number;
}

export interface Allocation {
  categoryId: string;
  amount: Minor;
}

export interface Budget {
  id: string;
  kind: 'month' | 'custom';
  period?: PeriodKey;
  name?: string;
  start?: ISODate;
  end?: ISODate;
  /** Custom budgets: money set aside for it. Null means "use income received in these dates". */
  pot?: Minor | null;
  carryover: Carryover;
  allocations: Allocation[];
}

export type Frequency = 'weekly' | 'monthly' | 'quarterly' | 'biannual' | 'yearly' | 'custom';
export type IntervalUnit = 'day' | 'week' | 'month' | 'year';

export interface Bill {
  id: string;
  name: string;
  amount: Minor;
  categoryId: string;
  frequency: Frequency;
  every: number;
  unit: IntervalUnit;
  nextDue: ISODate;
  /** Original day of month, so a bill due on the 31st returns to the 31st after February. */
  anchorDay: number;
  /** 'default' follows Settings, 'off' silences, a number is days before. */
  reminder: 'default' | 'off' | number;
  notes: string;
  createdAt: number;
}

export interface BillPayment {
  id: string;
  billId: string;
  dueDate: ISODate;
  paidDate: ISODate;
  amount: Minor;
  txId?: string | null;
  createdAt: number;
}

export interface Goal {
  id: string;
  name: string;
  target: Minor;
  starting: Minor;
  targetDate: ISODate | null;
  color: string;
  createdAt: number;
}

/** Positive adds to the goal, negative takes out. */
export interface Contribution {
  id: string;
  goalId: string;
  amount: Minor;
  date: ISODate;
  txId?: string | null;
  createdAt: number;
}

export interface NotificationSettings {
  enabled: boolean;
  enabledOn: ISODate | null;
  upcoming: boolean;
  dueToday: boolean;
  overdue: boolean;
  monthly: boolean;
  weekly: boolean;
  leadDays: number;
  time: string;
  overdueEvery: 'once' | 'daily' | 'weekly';
  weeklyDay: number;
  quiet: boolean;
  quietStart: string;
  quietEnd: string;
  showAmounts: boolean;
}

export interface Settings {
  name: string;
  currency: string;
  theme: 'dark' | 'light' | 'system';
  startDay: number;
  rollBalance: boolean;
  defaultCarryover: Carryover;
  warnAt: number;
  notifications: NotificationSettings;
  lastBackupAt: number | null;
  installDismissed: boolean;
}

export interface Snapshot {
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  bills: Bill[];
  payments: BillPayment[];
  goals: Goal[];
  contributions: Contribution[];
  settings: Settings;
}
