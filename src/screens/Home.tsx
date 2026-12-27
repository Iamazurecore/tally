import { ArrowDownLeft, ArrowUpRight, CalendarClock, ChartNoAxesColumn, PieChart, Search, UserRound, Wallet, X } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { saveSettings } from '../db/actions';
import { summarise } from '../lib/budget';
import { diffDays, periodMonth } from '../lib/dates';
import { percent } from '../lib/money';
import { goalSaved, monthSeries } from '../lib/reports';
import { BillRow, CategoryColumns, IncomeExpense, TxRow } from '../components/blocks';
import { hue } from '../components/icons';
import { Button, Card, Empty, IconButton, PeriodSwitcher, Progress, Row, Section, TextLink } from '../components/ui';
import { useApp } from '../state/app';
import { promptInstall, useInstallMode } from '../state/platform';

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

function InstallPrompt() {
  const { data, run } = useApp();
  const mode = useInstallMode();
  if (data.settings.installDismissed || (mode !== 'ios' && mode !== 'prompt') || !data.transactions.length) return null;
  return (
    <div className="mt-3 flex items-center gap-3 rounded-card bg-surface p-4">
      <div className="min-w-0 flex-1">
        <p className="font-medium">Keep Tally on your Home Screen</p>
        <p className="text-xs text-ink-2">{mode === 'ios' ? 'Tap Share, then Add to Home Screen.' : 'It opens full screen and works offline.'}</p>
      </div>
      {mode === 'prompt' && <Button className="min-h-11 px-4 text-xs" onClick={() => void promptInstall()}>Install</Button>}
      <IconButton icon={X} label="Dismiss" className="-mr-2 bg-transparent" onClick={() => void run(() => saveSettings({ installDismissed: true }))} />
    </div>
  );
}

export function Home() {
  const { data, today, period, m, open } = useApp();
  const s = useMemo(() => summarise(data, period), [data, period]);
  const series = useMemo(() => monthSeries(data, period), [data, period]);
  const { name } = data.settings;
  const due = data.bills.filter((b) => diffDays(today, b.nextDue) <= 7).slice(0, 3);
  const b = s.budget;
  const used = b.limitTotal > 0 ? b.spentPlanned / b.limitTotal : 0;
  const hasHistory = series.some((p) => p.income || p.spent);

  const actions = [
    { label: 'Expense', icon: ArrowUpRight, color: 'rose', go: () => open({ kind: 'transaction', type: 'expense' }) },
    { label: 'Income', icon: ArrowDownLeft, color: 'sage', go: () => open({ kind: 'transaction', type: 'income' }) },
    { label: 'Budget', icon: PieChart, color: 'butter', go: () => open({ kind: 'allocation', period }) },
    { label: 'Bill', icon: CalendarClock, color: 'peri', go: () => open({ kind: 'bill' }) },
  ] as const;

  return (
    <>
      <header className="flex items-center gap-2 pb-4">
        <h1 className="min-w-0 flex-1 text-[1.375rem] leading-tight tracking-[-0.02em]">
          <span className="block text-ink-2">{greeting()}{name && ','}</span>
          {name && <span className="block truncate font-semibold">{name}</span>}
        </h1>
        <Link to="/activity?find=1" aria-label="Search transactions" title="Search transactions" className="press grid size-11 shrink-0 place-items-center rounded-full bg-surface"><Search size={20} strokeWidth={1.9} aria-hidden /></Link>
        <Link to="/settings" aria-label="Profile and settings" title="Profile and settings" className="press grid size-11 shrink-0 place-items-center rounded-full bg-surface font-semibold">
          {name ? name[0].toUpperCase() : <UserRound size={20} strokeWidth={1.9} aria-hidden />}
        </Link>
      </header>

      <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-6">
        <div>
          <section className="hero rounded-[28px] p-3" aria-label="This month">
            <PeriodSwitcher onHero />
            <div className="px-2 pt-8 pb-2">
              <p className="text-[color:var(--hero-ink-2)]">Available balance</p>
              <p className={`figure mt-1 break-words ${m(s.available).length > 11 ? 'text-[2.25rem]' : 'text-[3.125rem]'}`}>{m(s.available)}</p>
              {data.settings.rollBalance && s.opening !== 0 && <p className="num mt-1 text-xs text-[color:var(--hero-ink-2)]">Includes {m(s.opening)} from earlier months</p>}
            </div>
          </section>

          <Card rows className="mt-3">
            <Row label="Income" value={<span className="font-medium text-ink">{m(s.income)}</span>} to="/income" />
            <Row label="Expenses" value={<span className="font-medium text-ink">{m(s.spent)}</span>} to="/activity?type=expense&month=current" />
            <Row label="Planned" value={<span className="font-medium text-ink">{m(b.allocated)}</span>} to="/budget" />
            <Row label="Left after plans" sub={b.lines.length ? `${m(s.stillPlanned)} of your plan is still to spend` : undefined} value={<span className={s.afterPlans < 0 ? 'font-medium text-over' : 'font-medium text-ink'}>{m(s.afterPlans)}</span>} />
          </Card>

          <div className="mt-3 grid grid-cols-4 gap-2" role="group" aria-label="Quick actions">
            {actions.map((a) => (
              <button key={a.label} type="button" aria-label={`Add ${a.label.toLowerCase()}`} onClick={a.go} className="press flex min-h-[84px] min-w-0 flex-col items-start justify-between rounded-[20px] bg-surface p-3 text-left">
                <a.icon size={20} strokeWidth={2} style={{ color: hue(a.color) }} aria-hidden />
                <span className="text-xs leading-tight"><span className="block text-ink-3">Add</span>{' '}<span className="font-medium">{a.label}</span></span>
              </button>
            ))}
          </div>
          <InstallPrompt />

          {due.length > 0 && (
            <Section title="Bills due soon" action={<TextLink to="/bills">All bills</TextLink>}>
              <Card rows>{due.map((x) => <BillRow key={x.id} bill={x} />)}</Card>
            </Section>
          )}

          <Section title="Recent" action={data.transactions.length > 0 && <TextLink to="/activity">See all</TextLink>}>
            {data.transactions.length ? (
              <Card rows>{data.transactions.slice(0, 5).map((t) => <TxRow key={t.id} t={t} />)}</Card>
            ) : (
              <Empty icon={Wallet} title="Nothing recorded yet" text="Start with the money you've received this month. Everything else is worked out from there."
                action={<Button onClick={() => open({ kind: 'transaction', type: 'income' })}>Add income</Button>} />
            )}
          </Section>
        </div>

        <div className="wide:[&>section:first-child]:mt-0">
          {s.byCategory.length > 0 && (
            <Section title="Where it went" action={<TextLink to="/reports">Report</TextLink>}>
              <Card><CategoryColumns items={s.byCategory} /></Card>
            </Section>
          )}
          {b.lines.length > 0 && (
            <Section title="Budget used" action={<TextLink to="/budget">Open plan</TextLink>}>
              <Card>
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <span className="figure text-2xl">{percent(used)}</span>
                  <span className="num text-xs text-ink-2">{m(b.spentPlanned)} of {m(b.limitTotal)}</span>
                </div>
                <Progress ratio={used} height={10} label="Budget used" color={used > 1 ? 'var(--over)' : hue('butter')} />
                {b.lines.some((l) => l.state === 'over') && <p className="mt-3 text-xs text-over">{b.lines.filter((l) => l.state === 'over').length} over the limit you set</p>}
              </Card>
            </Section>
          )}
          {hasHistory && <Section title="Income and expenses"><Card><IncomeExpense points={series} /></Card></Section>}
          {data.goals.length > 0 && (
            <Section title="Savings goals" action={<TextLink to="/goals">All goals</TextLink>}>
              <Card className="space-y-4">
                {data.goals.slice(0, 3).map((g) => {
                  const saved = goalSaved(data, g);
                  return (
                    <Link key={g.id} to={`/goals/${g.id}`} className="press block">
                      <span className="mb-2 flex justify-between gap-3"><span className="truncate">{g.name}</span><span className="num text-ink-2">{percent(saved / g.target)}</span></span>
                      <Progress ratio={saved / g.target} color={hue(g.color)} label={`${g.name} progress`} />
                    </Link>
                  );
                })}
              </Card>
            </Section>
          )}
          <Section>
            <Card rows>
              <Row icon={ChartNoAxesColumn} label={`${periodMonth(period)} report`} to="/reports" />
              {!data.goals.length && <Row icon={Wallet} label="Savings goals" to="/goals" />}
            </Card>
          </Section>
        </div>
      </div>
    </>
  );
}
