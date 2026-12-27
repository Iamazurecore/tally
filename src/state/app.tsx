import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { loadSnapshot } from '../db/db';
import { periodOf, todayISO } from '../lib/dates';
import { money } from '../lib/money';
import type { Category, ISODate, Minor, PeriodKey, Snapshot, TxType } from '../lib/types';

/** Sheets live in history state, so the system Back gesture closes them. */
export type SheetState =
  | { kind: 'transaction'; id?: string; type?: TxType; categoryId?: string }
  | { kind: 'allocation'; period?: PeriodKey; budgetId?: string; categoryId?: string }
  | { kind: 'custom-budget'; id?: string }
  | { kind: 'bill'; id?: string }
  | { kind: 'pay'; id: string }
  | { kind: 'goal'; id?: string }
  | { kind: 'contribution'; goalId: string; out?: boolean }
  | { kind: 'category'; id?: string; type?: TxType };

export interface Toast { id: number; text: string; undo?: () => Promise<unknown> }

interface App {
  data: Snapshot;
  today: ISODate;
  period: PeriodKey;
  setPeriod: (p: PeriodKey) => void;
  m: (v: Minor, opts?: { whole?: boolean; sign?: boolean }) => string;
  cat: (id: string) => Category;
  open: (s: SheetState) => void;
  toast: (text: string, undo?: Toast['undo']) => void;
  dismiss: (id: number) => void;
  /** Runs a write. Reports failure instead of losing it silently. Resolves to undefined on failure. */
  run: <T>(work: () => Promise<T>) => Promise<T | undefined>;
}

/** Kept apart from App so opening a form or showing a message doesn't redraw the page behind it. */
interface Overlay { sheet: SheetState | null; close: () => void; toasts: Toast[] }
const OverlayCtx = createContext<Overlay | null>(null);
export const useOverlay = () => {
  const v = useContext(OverlayCtx);
  if (!v) throw new Error('useOverlay must be used inside AppProvider');
  return v;
};

const Ctx = createContext<App | null>(null);
export const useApp = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
};

const MISSING: Category = { id: '', type: 'expense', name: 'Other', icon: 'circle-ellipsis', color: 'ash', order: 0 };

type Loaded = { data: Snapshot } | { error: unknown };

export function AppProvider({ children, loading, failed }: { children: ReactNode; loading: ReactNode; failed: (e: unknown) => ReactNode }) {
  const loaded = useLiveQuery<Loaded>(() => loadSnapshot().then((data) => ({ data }), (error: unknown) => ({ error })));
  if (!loaded) return loading;
  if ('error' in loaded) return failed(loaded.error);
  return <Ready data={loaded.data}>{children}</Ready>;
}

function Ready({ data, children }: { data: Snapshot; children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [today, setToday] = useState(() => todayISO());
  const { startDay, currency, theme } = data.settings;
  const current = periodOf(today, startDay);
  // Null follows the calendar, so the app moves on by itself when a new month starts.
  const [picked, setPicked] = useState<PeriodKey | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextToast = useRef(1);

  useEffect(() => {
    const tick = () => setToday(todayISO());
    const timer = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, []);

  useEffect(() => {
    try { localStorage.setItem('tally:theme', theme); } catch { /* Private mode: the theme still applies below. */ }
    const system = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && system.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0f0f10' : '#f2f2ef');
    };
    apply();
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [theme]);

  const sheet = (location.state as { sheet?: SheetState } | null)?.sheet ?? null;
  // Navigation functions change on every location change, so they are read through a ref to keep `open` stable.
  const go = useRef({ navigate, path: '' });
  go.current = { navigate, path: location.pathname + location.search };
  const open = useCallback((s: SheetState) => void go.current.navigate(go.current.path, { state: { sheet: s } }), []);
  const close = useCallback(() => void go.current.navigate(-1), []);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((text: string, undo?: Toast['undo']) => {
    const id = nextToast.current++;
    setToasts([{ id, text, undo }]);
    setTimeout(() => dismiss(id), undo ? 6000 : 3500);
  }, [dismiss]);

  const run = useCallback(async <T,>(work: () => Promise<T>) => {
    try {
      return await work();
    } catch (e) {
      console.warn(e);
      const full = e instanceof Error && /quota/i.test(`${e.name} ${e.message}`);
      toast(full ? "Couldn't save. This device is out of storage." : `Couldn't save. ${e instanceof Error ? e.message : 'Try again.'}`);
      return undefined;
    }
  }, [toast]);

  const categories = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);

  const value = useMemo<App>(() => ({
    data, today, period: picked ?? current, setPeriod: (p) => setPicked(p === current ? null : p),
    m: (v, o) => money(v, currency, o), cat: (id) => categories.get(id) ?? MISSING,
    open, toast, dismiss, run,
  }), [data, today, picked, current, currency, categories, open, toast, dismiss, run]);
  const sheetKey = sheet && JSON.stringify(sheet);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- compared by content
  const overlay = useMemo<Overlay>(() => ({ sheet, close, toasts }), [sheetKey, close, toasts]);

  return <Ctx.Provider value={value}><OverlayCtx.Provider value={overlay}>{children}</OverlayCtx.Provider></Ctx.Provider>;
}
