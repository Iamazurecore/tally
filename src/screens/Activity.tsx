import { Plus, ReceiptText, Search, SearchX, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { totals, txPeriod } from '../lib/budget';
import { fmtDay, periodLabel } from '../lib/dates';
import type { Transaction } from '../lib/types';
import { TxRow } from '../components/blocks';
import { Button, Card, Empty, IconButton, Page, Segmented, Select } from '../components/ui';
import { useApp } from '../state/app';

const PAGE = 100;

export function Activity() {
  const { data, today, period, m, open } = useApp();
  const [params, setParams] = useSearchParams();
  const search = useRef<HTMLInputElement>(null);
  const [limit, setLimit] = useState(PAGE);
  // Held here, not read from the URL, because the router applies URL changes late and quick taps would undo each other.
  const [filters, setFilters] = useState(() => ({
    q: params.get('q') ?? '', type: (params.get('type') ?? 'all') as 'all' | 'income' | 'expense',
    month: params.get('month') === 'current' ? period : (params.get('month') ?? 'all'),
    category: params.get('category') ?? 'all', sort: params.get('sort') ?? 'newest',
  }));
  const { q, type, month, category, sort } = filters;
  const [find] = useState(() => params.has('find'));
  const set = (patch: Partial<typeof filters>) => { setLimit(PAGE); setFilters((f) => ({ ...f, ...patch })); };
  // Keeps the URL in step, so the view survives a reload.
  useEffect(() => {
    const next = Object.entries({ q, type, month, category, sort }).filter(([, v]) => v && v !== 'all' && v !== 'newest');
    setParams(Object.fromEntries(next), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setParams changes on every navigation
  }, [q, type, month, category, sort]);
  useEffect(() => { if (find) search.current?.focus(); }, [find]);

  const months = useMemo(() => {
    const all = new Set(data.transactions.map((t) => txPeriod(t, data.settings)));
    if (month !== 'all') all.add(month);
    return [...all].sort().reverse();
  }, [data, month]);

  const list = useMemo(() => {
    const words = q.trim().toLowerCase();
    const out = data.transactions.filter((t) =>
      (type === 'all' || t.type === type) && (month === 'all' || txPeriod(t, data.settings) === month) &&
      (category === 'all' || t.categoryId === category) && (!words || t.title.toLowerCase().includes(words) || t.notes.toLowerCase().includes(words)));
    if (sort === 'oldest') out.reverse();
    if (sort === 'highest') out.sort((a, b) => b.amount - a.amount);
    if (sort === 'lowest') out.sort((a, b) => a.amount - b.amount);
    return out;
  }, [data, q, type, month, category, sort]);

  const byDay = sort === 'newest' || sort === 'oldest';
  const groups = useMemo(() => {
    const out: { date: string; items: Transaction[] }[] = [];
    for (const t of list.slice(0, limit)) {
      const last = out.at(-1);
      if (byDay && last?.date === t.date) last.items.push(t);
      else if (!byDay && last) last.items.push(t);
      else out.push({ date: t.date, items: [t] });
    }
    return out;
  }, [list, limit, byDay]);

  const sum = totals(list);
  const filtered = q || type !== 'all' || month !== 'all' || category !== 'all';
  const cats = data.categories.filter((c) => type === 'all' || c.type === type);

  return (
    <Page title="Activity" action={<IconButton icon={Plus} label="Add transaction" onClick={() => open({ kind: 'transaction', type: type === 'income' ? 'income' : 'expense' })} />}>
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input ref={search} type="search" aria-label="Search transactions" placeholder="Search titles and notes" value={q} onChange={(e) => set({ q: e.target.value })} className="h-12 w-full appearance-none rounded-full bg-surface pr-12 pl-11" />
        {q && <button type="button" aria-label="Clear search" onClick={() => { set({ q: '' }); search.current?.focus(); }} className="absolute top-0.5 right-1 grid size-11 place-items-center text-ink-2"><X size={17} aria-hidden /></button>}
      </div>
      <div className="mt-2.5"><Segmented label="Type" value={type} options={[{ value: 'all', label: 'All' }, { value: 'expense', label: 'Expenses' }, { value: 'income', label: 'Income' }]}
        onChange={(v) => set({ type: v, ...(v !== 'all' && data.categories.find((c) => c.id === category)?.type !== v && { category: 'all' }) })} /></div>
      <div className="mt-2.5 grid grid-cols-[1fr_1.15fr_1fr] gap-2">
        {[
          <Select key="m" label="Month" value={month} onChange={(v) => set({ month: v })} options={[{ value: 'all', label: 'Month' }, ...months.map((p) => ({ value: p, label: periodLabel(p, data.settings.startDay) }))]} />,
          <Select key="c" label="Category" value={category} onChange={(v) => set({ category: v })} options={[{ value: 'all', label: 'Category' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />,
          <Select key="s" label="Sort by" value={sort} onChange={(v) => set({ sort: v })} options={[{ value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' }, { value: 'highest', label: 'Highest' }, { value: 'lowest', label: 'Lowest' }]} />,
        ].map((el) => <div key={el.key} className="min-w-0 rounded-2xl bg-surface pr-2.5 pl-3.5 [&_select]:pr-5 [&_select]:text-left">{el}</div>)}
      </div>

      {list.length > 0 ? (
        <>
          <p className="num mt-4 flex flex-wrap justify-between gap-x-4 px-1 text-xs text-ink-2" aria-live="polite">
            <span>{list.length} {list.length === 1 ? 'transaction' : 'transactions'}</span>
            <span>{[sum.income > 0 && `${m(sum.income)} in`, sum.spent > 0 && `${m(sum.spent)} out`].filter(Boolean).join(' · ')}</span>
          </p>
          {groups.map((g, i) => (
            <section key={`${g.date}${i}`} className="mt-4">
              {byDay && <h2 className="mb-1.5 px-1 text-xs font-medium text-ink-2">{fmtDay(g.date, today)}</h2>}
              <Card rows>{g.items.map((t) => <TxRow key={t.id} t={t} showDate={!byDay} />)}</Card>
            </section>
          ))}
          {list.length > limit && <Button variant="quiet" className="mt-4 w-full" onClick={() => setLimit((n) => n + PAGE)}>Show more</Button>}
        </>
      ) : (
        <div className="mt-5">
          {filtered ? <Empty icon={SearchX} title="No matches" text="Try a different word or clear the filters." action={<Button variant="quiet" onClick={() => set({ q: '', type: 'all', month: 'all', category: 'all' })}>Clear filters</Button>} />
            : <Empty icon={ReceiptText} title="No transactions yet" text="Every expense and payment you record shows up here." action={<Button onClick={() => open({ kind: 'transaction' })}>Add a transaction</Button>} />}
        </div>
      )}
    </Page>
  );
}
