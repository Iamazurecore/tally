import { ChartNoAxesColumn, TrendingDown, TrendingUp } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDays, periodMonth } from '../lib/dates';
import { percent } from '../lib/money';
import { buildReport, cumulative, monthSeries } from '../lib/reports';
import { IncomeExpense } from '../components/blocks';
import { CatIcon, hue } from '../components/icons';
import { Card, Empty, Page, PeriodSwitcher, Progress, Row, Section, TextLink } from '../components/ui';
import { useApp } from '../state/app';

const PaceChart = lazy(() => import('../components/charts').then((x) => ({ default: x.PaceChart })));

export function Reports() {
  const { data, today, period, setPeriod, m, cat } = useApp();
  const [params, setParams] = useSearchParams();
  const linked = params.get('m');
  // A "month is ready" notification opens the month it is about.
  useEffect(() => {
    if (!linked) return;
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(linked)) setPeriod(linked);
    setParams({}, { replace: true });
  }, [linked, setPeriod, setParams]);

  const r = useMemo(() => buildReport(data, period, today), [data, period, today]);
  const series = useMemo(() => monthSeries(data, period), [data, period]);
  const { month: s, previous } = r;
  const now = useMemo(() => cumulative(s, today), [s, today]);
  const before = useMemo(() => cumulative(previous, today), [previous, today]);
  const max = s.byCategory[0]?.spent ?? 1;
  const planned = s.budget.lines;
  const kept = planned.filter((l) => l.state !== 'over').length;

  const compare = [
    { label: 'Income', now: s.income, before: r.previousToDate.income }, { label: 'Spending', now: s.spent, before: r.previousToDate.spent },
  ];

  return (
    <Page title="Report" back="/">
      <PeriodSwitcher />
      {!s.txs.length ? <div className="mt-4"><Empty icon={ChartNoAxesColumn} title={`Nothing recorded for ${periodMonth(period)}`} text="Reports are built only from what you enter." /></div> : (
        <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-6">
          <div>
            <Card rows className="mt-4">
              <Row label="Income" value={<span className="font-medium text-ink">{m(s.income)}</span>} />
              <Row label="Spending" value={<span className="font-medium text-ink">{m(s.spent)}</span>} />
              <Row label="Savings" sub={r.savingsPlanned > 0 ? `${m(r.savingsPlanned)} planned` : 'Included in spending'} value={<span className="font-medium text-ink">{m(s.saved)}</span>} />
              <Row label="Left over" value={<span className={s.income - s.spent < 0 ? 'font-medium text-over' : 'font-medium text-ink'}>{m(s.income - s.spent)}</span>} />
            </Card>
            {r.insights.length > 0 && (
              <Section title="What stands out"><Card rows>{r.insights.map((t) => <p key={t} className="num py-3.5 text-pretty">{t}</p>)}</Card></Section>
            )}
            <Section title={`Compared with ${periodMonth(previous.period)}`} action={r.partial && <span className="text-xs text-ink-3">Same days</span>}>
              <Card rows>
                {compare.map((c) => {
                  const d = c.now - c.before;
                  const Icon = d > 0 ? TrendingUp : TrendingDown;
                  return <Row key={c.label} label={c.label} sub={`${m(c.before)} then`} value={c.before === 0 ? 'No comparison' : (
                    <span className="flex items-center justify-end gap-1.5 text-ink">{d !== 0 && <Icon size={16} aria-hidden className="text-ink-3" />}{d === 0 ? 'No change' : `${m(d, { sign: true })} (${percent(Math.abs(d) / c.before)})`}</span>)} />;
                })}
              </Card>
            </Section>
            {s.spent > 0 && now.length > 0 && (
              <Section title="Spending through the month"><Card><Suspense fallback={<div className="h-52" />}>
                <PaceChart current={now} previous={before} start={addDays(s.start, 0)} labels={[periodMonth(period), periodMonth(previous.period)]} />
              </Suspense></Card></Section>
            )}
          </div>
          <div>
            {s.byCategory.length > 0 && (
              <Section title="Spending by category" className="wide:mt-4"><Card className="space-y-4">{s.byCategory.map((c) => (
                <div key={c.categoryId} className="flex items-center gap-3">
                  <CatIcon cat={cat(c.categoryId)} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex justify-between gap-3 text-xs"><span className="truncate">{cat(c.categoryId).name}</span><span className="num shrink-0 text-ink-2"><span className="text-ink">{m(c.spent)}</span> · {percent(c.spent / s.spent)}</span></div>
                    <Progress ratio={c.spent / max} height={6} color={hue(cat(c.categoryId).color)} label={`${cat(c.categoryId).name} share`} />
                  </div>
                </div>
              ))}</Card></Section>
            )}
            <Section title="Budget performance" action={<TextLink to="/budget">Open plan</TextLink>}>
              <Card rows>
                {planned.length ? <>
                  <Row label="Within limit" value={`${kept} of ${planned.length}`} />
                  {planned.map((l) => <Row key={l.categoryId} label={cat(l.categoryId).name} sub={`${m(l.spent)} of ${m(l.limit)}`} value={<span className={l.state === 'over' ? 'text-over' : ''}>{l.remaining < 0 ? `${m(-l.remaining)} over` : `${m(l.remaining)} left`}</span>} />)}
                </> : <Row label="No plan for this month" to="/budget" />}
              </Card>
            </Section>
            <Section title="Last six months"><Card><IncomeExpense points={series} /></Card></Section>
          </div>
        </div>
      )}
    </Page>
  );
}
