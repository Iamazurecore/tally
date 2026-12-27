import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtShort, addDays, periodMonth, periodShort } from '../lib/dates';
import { moneyRound } from '../lib/money';
import type { MonthPoint } from '../lib/reports';
import type { ISODate, Minor } from '../lib/types';
import { useApp } from '../state/app';

const tick = { fill: 'var(--ink-3)', fontSize: 12 };

export function Legend({ items }: { items: { color: string; label: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-2">
          <span aria-hidden className="h-0 w-3.5 border-t-[3px]" style={{ borderColor: i.color, borderStyle: i.dashed ? 'dotted' : 'solid' }} />{i.label}
        </span>
      ))}
    </div>
  );
}

function Tip({ title, rows }: { title: string; rows: { label: string; value: string; color: string }[] }) {
  return (
    <div className="rounded-xl bg-raised px-3 py-2 text-xs shadow-lg">
      <p className="text-ink-2">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="num mt-0.5 flex items-center gap-2 whitespace-nowrap">
          <span aria-hidden className="size-2 rounded-full" style={{ background: r.color }} />
          <span className="flex-1 text-ink-2">{r.label}</span><span className="font-medium">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

export default function IncomeExpenseChart({ points }: { points: MonthPoint[] }) {
  const { m, data } = useApp();
  const cur = data.settings.currency;
  return (
    <figure>
      <Legend items={[{ color: 'var(--income)', label: 'Income' }, { color: 'var(--expense)', label: 'Expenses' }]} />
      <div className="mt-3 h-44" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="period" tickFormatter={periodShort} tick={tick} tickLine={false} axisLine={false} interval={0} />
            <YAxis width={52} tickCount={4} tickFormatter={(v: number) => moneyRound(v, cur)} tick={tick} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: 'var(--line)' }} isAnimationActive={false} content={({ active, payload }) => {
              const p = payload?.[0]?.payload as MonthPoint | undefined;
              return active && p ? <Tip title={periodMonth(p.period)} rows={[
                { label: 'Income', value: m(p.income), color: 'var(--income)' }, { label: 'Expenses', value: m(p.spent), color: 'var(--expense)' }]} /> : null;
            }} />
            <Bar dataKey="income" fill="var(--income)" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
            <Bar dataKey="spent" fill="var(--expense)" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Income and expenses by month</caption>
        <thead><tr><th>Month</th><th>Income</th><th>Expenses</th></tr></thead>
        <tbody>{points.map((p) => <tr key={p.period}><td>{periodMonth(p.period)}</td><td>{m(p.income)}</td><td>{m(p.spent)}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

export function PaceChart({ current, previous, start, labels }: { current: Minor[]; previous: Minor[]; start: ISODate; labels: [string, string] }) {
  const { m, data } = useApp();
  const cur = data.settings.currency;
  const points = Array.from({ length: Math.max(current.length, previous.length) }, (_, i) => ({ i, now: current[i], before: previous[i] }));
  return (
    <figure>
      <Legend items={[{ color: 'var(--expense)', label: labels[0] }, { color: 'var(--ink-3)', label: labels[1], dashed: true }]} />
      <div className="mt-3 h-44" role="img" aria-label={`Running total of spending. ${labels[0]}: ${m(current.at(-1) ?? 0)}. ${labels[1]}: ${m(previous.at(-1) ?? 0)}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 6, right: 6, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="i" type="number" domain={[0, 'dataMax']} ticks={[0, 7, 14, 21, 28].filter((d) => d < points.length)} tickFormatter={(i: number) => String(i + 1)} tick={tick} tickLine={false} axisLine={false} />
            <YAxis width={52} tickCount={4} tickFormatter={(v: number) => moneyRound(v, cur)} tick={tick} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ stroke: 'var(--ink-3)' }} isAnimationActive={false} content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof points)[number] | undefined;
              return active && p ? <Tip title={`Day ${p.i + 1} · ${fmtShort(addDays(start, p.i))}`} rows={[
                ...(p.now === undefined ? [] : [{ label: labels[0], value: m(p.now), color: 'var(--expense)' }]),
                ...(p.before === undefined ? [] : [{ label: labels[1], value: m(p.before), color: 'var(--ink-3)' }])]} /> : null;
            }} />
            <Line dataKey="before" stroke="var(--ink-3)" strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
            <Line dataKey="now" stroke="var(--expense)" strokeWidth={2.5} strokeLinecap="round" dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
