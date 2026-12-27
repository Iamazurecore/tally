import { AnimatePresence, motion } from 'framer-motion';
import { CalendarClock, ChartNoAxesColumn, HandCoins, House, PieChart, Plus, ReceiptText, Settings as Cog, Target, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { billsNeedingAttention } from '../lib/notify';
import { AllocationSheet, CustomBudgetSheet } from '../sheets/BudgetSheets';
import { BillSheet, PaySheet } from '../sheets/BillSheets';
import { CategorySheet } from '../sheets/CategorySheet';
import { ContributionSheet, GoalSheet } from '../sheets/GoalSheets';
import { TransactionSheet } from '../sheets/TransactionSheet';
import { useApp, type SheetState } from '../state/app';
import { IS_PREVIEW, useNotifier } from '../state/platform';
import { Button, cx } from './ui';
import { UpdatePrompt } from './UpdatePrompt';

type Tab = { to: string; label: string; icon: LucideIcon };
const TABS: Tab[] = [
  { to: '/', label: 'Home', icon: House }, { to: '/activity', label: 'Activity', icon: ReceiptText }, { to: '/budget', label: 'Budget', icon: PieChart },
  { to: '/bills', label: 'Bills', icon: CalendarClock }, { to: '/settings', label: 'Settings', icon: Cog },
];
const SIDE: Tab[] = [...TABS.slice(0, 4), { to: '/income', label: 'Income', icon: HandCoins }, { to: '/goals', label: 'Savings goals', icon: Target }, { to: '/reports', label: 'Reports', icon: ChartNoAxesColumn }, TABS[4]];

function CurrentSheet({ s, onClose }: { s: SheetState; onClose: () => void }) {
  switch (s.kind) {
    case 'transaction': return <TransactionSheet {...s} onClose={onClose} />;
    case 'allocation': return <AllocationSheet {...s} onClose={onClose} />;
    case 'custom-budget': return <CustomBudgetSheet {...s} onClose={onClose} />;
    case 'bill': return <BillSheet {...s} onClose={onClose} />;
    case 'pay': return <PaySheet {...s} onClose={onClose} />;
    case 'goal': return <GoalSheet {...s} onClose={onClose} />;
    case 'contribution': return <ContributionSheet {...s} onClose={onClose} />;
    case 'category': return <CategorySheet {...s} onClose={onClose} />;
  }
}

function useScrollMemory() {
  const { pathname } = useLocation();
  const type = useNavigationType();
  const saved = useRef(new Map<string, number>());
  const current = useRef(pathname);
  useEffect(() => {
    history.scrollRestoration = 'manual';
    const save = () => saved.current.set(current.current, scrollY);
    addEventListener('scroll', save, { passive: true });
    return () => removeEventListener('scroll', save);
  }, []);
  // Before paint, so a new page is never seen at the old page's scroll position.
  useLayoutEffect(() => {
    if (current.current === pathname) return;
    current.current = pathname;
    scrollTo(0, type === 'POP' ? (saved.current.get(pathname) ?? 0) : 0);
  }, [pathname, type]);
}

export function Shell({ children }: { children: ReactNode }) {
  const { sheet, open, close, toasts, dismiss, run, data, today } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  useScrollMemory();
  useNotifier(useCallback((p: string) => navigate(p), [navigate]));

  // Home Screen shortcuts open "#/?add=expense".
  const add = new URLSearchParams(location.search).get('add');
  useEffect(() => {
    if (add !== 'expense' && add !== 'income') return;
    navigate('/', { replace: true });
    navigate('/', { state: { sheet: { kind: 'transaction', type: add } } });
  }, [add, navigate]);

  // A double tap must not go back two screens.
  const closing = useRef<SheetState | null>(null);
  useEffect(() => { closing.current = null; }, [sheet]);
  const closeOnce = () => { if (!sheet || closing.current === sheet) return; closing.current = sheet; close(); };

  const due = billsNeedingAttention(data.bills, today);
  const tab = TABS.findIndex((t) => (t.to === '/' ? location.pathname === '/' : location.pathname.startsWith(t.to)));
  const plus = () => open({ kind: 'transaction' });
  const badge = (to: string) => to === '/bills' && due > 0 && <span className="absolute top-1.5 left-1/2 ml-2 size-2 rounded-full bg-over"><span className="sr-only">{due} due</span></span>;

  return (
    <>
      <div className="status-strip" />
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line px-4 py-6 wide:flex">
        <p className="px-3 text-lg font-semibold tracking-[-0.02em]">Tally</p>
        <nav aria-label="Main" className="mt-7 flex-1 space-y-0.5">
          {SIDE.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => cx('flex min-h-11 items-center gap-3 rounded-2xl px-3 transition-colors', isActive ? 'bg-raised font-medium text-ink' : 'text-ink-2 hover:bg-surface')}>
              <t.icon size={19} strokeWidth={1.9} aria-hidden /><span className="flex-1">{t.label}</span>
              {t.to === '/bills' && due > 0 && <span className="num text-xs text-over">{due}<span className="sr-only"> due</span></span>}
            </NavLink>
          ))}
        </nav>
        <Button icon={Plus} onClick={plus}>Add</Button>
      </aside>

      <div className="wide:pl-60">
        <main className="mx-auto max-w-[620px] px-4 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+120px)] wide:max-w-[1060px] wide:px-8 wide:pt-8 wide:pb-16">
          {IS_PREVIEW && <p className="mb-4 rounded-2xl bg-surface px-4 py-3 text-xs text-ink-2">Preview. Try everything, but don't keep real records here: backups, offline use and notifications need the installed app.</p>}
          {children}
        </main>
      </div>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center gap-2 px-3 pb-[max(12px,calc(env(safe-area-inset-bottom)-6px))] wide:hidden">
        <nav aria-label="Main" className="pointer-events-auto relative flex min-w-0 max-w-[400px] flex-1 rounded-full border border-line p-1 shadow-[0_6px_18px_rgb(0_0_0/0.22)]" style={{ background: 'var(--bar)', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' }}>
          {/* One highlight that only ever slides sideways. A shared-layout animation here would also pick up page scrolling. */}
          <span data-pill aria-hidden className="absolute inset-y-1 left-1 w-[calc((100%-8px)/5)] rounded-full bg-raised transition-[translate,opacity] duration-200 ease-out" style={{ translate: `${Math.max(0, tab) * 100}% 0`, opacity: tab < 0 ? 0 : 1 }} />
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => cx('relative flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-micro font-medium', isActive ? 'text-tint' : 'text-ink-2')}>
              {({ isActive }) => <>
                <t.icon size={20} strokeWidth={isActive ? 2.2 : 1.8} className="relative" aria-hidden /><span className="relative">{t.label}</span>{badge(t.to)}
              </>}
            </NavLink>
          ))}
        </nav>
        <button type="button" aria-label="Add transaction" onClick={plus} className="press pointer-events-auto grid size-[62px] shrink-0 place-items-center rounded-full bg-primary text-on-primary shadow-[0_8px_28px_rgb(0_0_0/0.28)]"><Plus size={25} strokeWidth={2.1} aria-hidden /></button>
      </div>

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+88px)] z-30 flex justify-center px-4 wide:bottom-8 wide:pl-60">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="pointer-events-auto flex max-w-[440px] items-center gap-2 rounded-2xl bg-ink py-1 pr-1.5 pl-4 text-bg shadow-lg">
              <span className="min-w-0 py-2.5">{t.text}</span>
              {t.undo ? <button type="button" className="min-h-11 rounded-xl px-3 font-semibold" onClick={() => { dismiss(t.id); void run(t.undo!); }}>Undo</button> : <span className="w-2" />}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {!IS_PREVIEW && <UpdatePrompt />}
      <AnimatePresence>{sheet && <CurrentSheet key={JSON.stringify(sheet)} s={sheet} onClose={closeOnce} />}</AnimatePresence>
    </>
  );
}
