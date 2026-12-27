import { HandCoins, Plus } from 'lucide-react';
import { useMemo } from 'react';
import { sum, summarise, txPeriod } from '../lib/budget';
import { periodLabel, periodMonth } from '../lib/dates';
import { TxRow } from '../components/blocks';
import { CatIcon } from '../components/icons';
import { Button, Card, Empty, IconButton, Page, PeriodSwitcher, Row, Section } from '../components/ui';
import { useApp } from '../state/app';

export function Income() {
  const { data, period, setPeriod, m, cat, open } = useApp();
  const s = useMemo(() => summarise(data, period), [data, period]);
  const list = s.txs.filter((t) => t.type === 'income');
  const sources = [...new Set(list.map((t) => t.categoryId))].map((id) => ({ id, total: sum(list.filter((t) => t.categoryId === id), (t) => t.amount) })).sort((a, b) => b.total - a.total);
  const months = useMemo(() => {
    const all = new Map<string, number>();
    for (const t of data.transactions) if (t.type === 'income') { const p = txPeriod(t, data.settings); all.set(p, (all.get(p) ?? 0) + t.amount); }
    return [...all].sort((a, b) => b[0].localeCompare(a[0]));
  }, [data]);
  const add = () => open({ kind: 'transaction', type: 'income' });
  return (
    <Page title="Income" back="/" action={<IconButton icon={Plus} label="Add income" onClick={add} />}>
      <PeriodSwitcher />
      <p className="figure mt-6 text-center text-[2.75rem]">{m(s.income)}</p>
      <p className="mt-1 text-center text-ink-2">received</p>
      {list.length ? (
        <>
          <Section title="Sources"><Card rows>{sources.map((x) => (
            <div key={x.id} className="flex min-h-16 items-center gap-3 py-2.5"><CatIcon cat={cat(x.id)} /><span className="min-w-0 flex-1 truncate font-medium">{cat(x.id).name}</span><span className="num">{m(x.total)}</span></div>
          ))}</Card></Section>
          <Section title="Payments received"><Card rows>{list.map((t) => <TxRow key={t.id} t={t} />)}</Card></Section>
        </>
      ) : <div className="mt-7"><Empty icon={HandCoins} title={`No income for ${periodMonth(period)}`} text="Add each payment when it arrives. Months don't have to match." action={<Button onClick={add}>Add income</Button>} /></div>}
      {months.length > 0 && <Section title="By month"><Card rows>{months.map(([p, v]) => <Row key={p} label={<span className={p === period ? 'font-semibold' : ''}>{periodLabel(p, data.settings.startDay)}</span>} value={m(v)} onClick={() => { setPeriod(p); scrollTo({ top: 0 }); }} />)}</Card></Section>}
    </Page>
  );
}
