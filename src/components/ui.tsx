import { ChevronLeft, ChevronRight, ChevronsUpDown, type LucideIcon } from 'lucide-react';
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { periodLabel, shiftPeriod } from '../lib/dates';
import { currencySymbol } from '../lib/money';
import { useApp } from '../state/app';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/* ---------- page ---------- */

export function Page({ title, back, action, children }: { title: string; back?: string; action?: ReactNode; children: ReactNode }) {
  const navigate = useNavigate();
  const { key } = useLocation();
  return (
    <>
      <header className="flex min-h-11 items-center gap-2 pb-4">
        {back && (
          // "default" means this is the first screen opened, so there is nothing to go back to.
          <IconButton icon={ChevronLeft} label="Back" className="-ml-1" onClick={() => (key === 'default' ? navigate(back, { replace: true }) : navigate(-1))} />
        )}
        <h1 className="min-w-0 flex-1 truncate text-[1.625rem] font-semibold tracking-[-0.025em]">{title}</h1>
        {action}
      </header>
      {children}
    </>
  );
}

export function Section({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('mt-7', className)}>
      {title && (
        <div className="mb-2.5 flex min-h-6 items-center justify-between gap-3 px-1">
          <h2 className="text-base font-semibold tracking-[-0.015em]">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export const Card = ({ children, className, rows }: { children: ReactNode; className?: string; rows?: boolean }) => (
  <div className={cx('rounded-card bg-surface', rows ? 'rows overflow-hidden px-4' : 'p-4', className)}>{children}</div>
);

export const Note = ({ children }: { children: ReactNode }) => <p className="mt-2 px-4 text-xs text-ink-3">{children}</p>;

/* ---------- buttons ---------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'quiet' | 'danger'; icon?: LucideIcon };
export function Button({ variant = 'primary', icon: Icon, className, children, ...p }: BtnProps) {
  return (
    <button type="button" {...p} className={cx(
      'press flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-40',
      variant === 'primary' && 'bg-primary text-on-primary', variant === 'quiet' && 'bg-raised text-ink', variant === 'danger' && 'bg-raised text-over', className)}>
      {Icon && <Icon size={18} aria-hidden />}{children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...p} className={cx('press grid size-11 shrink-0 place-items-center rounded-full bg-surface text-ink disabled:opacity-30', className)}>
      <Icon size={20} strokeWidth={1.9} aria-hidden />
    </button>
  );
}

export const TextButton = ({ className, ...p }: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...p} className={cx('press -my-2.5 min-h-11 rounded-lg px-1 text-xs font-medium text-tint', className)} />
);
export const TextLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="press -my-2.5 flex min-h-11 items-center rounded-lg px-1 text-xs font-medium text-tint">{children}</Link>
);

/* ---------- rows ---------- */

export function Row({ label, value, sub, icon: Icon, to, onClick, tone, chevron }: {
  label: ReactNode; value?: ReactNode; sub?: ReactNode; icon?: LucideIcon; to?: string; onClick?: () => void; tone?: string; chevron?: boolean;
}) {
  const body = (
    <>
      {Icon && <Icon size={19} strokeWidth={1.8} className="shrink-0 text-ink-2" aria-hidden />}
      <span className="min-w-0 flex-1 text-left">
        <span className={cx('block', tone)}>{label}</span>
        {sub && <span className="block text-xs text-ink-3">{sub}</span>}
      </span>
      {value !== undefined && <span className="num min-w-0 text-right text-ink-2">{value}</span>}
      {(to || chevron) && <ChevronRight size={17} className="-mr-1 shrink-0 text-ink-3" aria-hidden />}
    </>
  );
  const cls = 'flex w-full min-h-[52px] items-center gap-3 py-2.5';
  if (to) return <Link to={to} className={cx(cls, 'press')}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cx(cls, 'press')}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

/* ---------- form controls ---------- */

export function Field({ label, error, children }: { label: string; error?: string | null; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <div className="flex min-h-[52px] items-center gap-4 py-1.5">
        <label htmlFor={id} className="shrink-0 text-ink-2">{label}</label>
        <div className="min-w-0 flex-1">{children(id)}</div>
      </div>
      {error && <p role="alert" className="pb-3 text-xs text-over">{error}</p>}
    </div>
  );
}

export const inputCls = 'block w-full min-h-11 bg-transparent text-right outline-none';
export const TextInput = (p: InputHTMLAttributes<HTMLInputElement>) => <input autoComplete="off" {...p} className={cx(inputCls, p.className)} />;

export function Select<T extends string | number>({ value, onChange, options, id, label, className }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; id?: string; label?: string; className?: string;
}) {
  return (
    <span className={cx('relative flex items-center justify-end', className)}>
      <select id={id} aria-label={label} value={value} className="min-h-11 w-full min-w-0 appearance-none truncate bg-transparent pr-6 text-right outline-offset-0"
        onChange={(e) => onChange((typeof value === 'number' ? Number(e.target.value) : e.target.value) as T)}>
        {options.map((o) => <option key={o.value} value={o.value} className="bg-surface text-ink">{o.label}</option>)}
      </select>
      <ChevronsUpDown size={15} className="pointer-events-none absolute right-0 text-ink-3" aria-hidden />
    </span>
  );
}

export function Switch({ checked, onChange, label, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className="flex min-h-[52px] w-full items-center gap-4 py-2.5 text-left disabled:opacity-45">
      <span className="min-w-0 flex-1">{label}{sub && <span className="block text-xs text-ink-3">{sub}</span>}</span>
      <span aria-hidden className={cx('relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200', checked ? 'bg-primary' : 'bg-raised')}>
        <span className={cx('absolute top-[3px] left-[3px] size-[25px] rounded-full transition-transform duration-200', checked ? 'translate-x-5 bg-on-primary' : 'bg-ink-2')} />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-full bg-surface p-1">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={cx('min-h-10 min-w-0 flex-1 truncate rounded-full px-2 text-xs font-medium transition-colors', o.value === value ? 'bg-raised text-ink' : 'text-ink-2')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The large centred amount at the top of every money form. */
export function AmountInput({ value, onChange, error, label = 'Amount', autoFocus }: { value: string; onChange: (v: string) => void; error?: string | null; label?: string; autoFocus?: boolean }) {
  const { data } = useApp();
  const id = useId();
  return (
    <div className="pt-2 pb-6 text-center">
      <label htmlFor={id} className="text-xs text-ink-2">{label}</label>
      <div className="figure mt-1 flex items-baseline justify-center gap-1 text-[2.75rem]">
        <span className={value ? 'text-ink' : 'text-ink-3'} aria-hidden>{currencySymbol(data.settings.currency)}</span>
        <input id={id} data-autofocus={autoFocus || undefined} inputMode="decimal" autoComplete="off" enterKeyHint="done" placeholder="0" value={value}
          aria-invalid={!!error} maxLength={14} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
          style={{ width: `${Math.max(1, value.length) * 0.62 + 0.25}em`, fontSize: '1em' }}
          className="max-w-[78%] bg-transparent outline-none" />
      </div>
      {error && <p role="alert" className="mt-1.5 text-xs text-over">{error}</p>}
    </div>
  );
}

/* ---------- display ---------- */

export function Progress({ ratio, color = 'var(--primary)', label, height = 8 }: { ratio: number; color?: string; label: string; height?: number }) {
  const r = Math.min(1, Math.max(0, ratio));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r * 100)} className="overflow-hidden rounded-full bg-well" style={{ height }}>
      <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${r * 100}%`, background: color, minWidth: r > 0 ? height : 0 }} />
    </div>
  );
}

export function Empty({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-card bg-surface px-6 py-10 text-center">
      <Icon size={26} strokeWidth={1.6} className="text-ink-3" aria-hidden />
      <p className="mt-3 font-semibold">{title}</p>
      <p className="mt-1 max-w-[34ch] text-ink-2">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PeriodSwitcher({ onHero }: { onHero?: boolean }) {
  const { period, setPeriod, data } = useApp();
  const btn = cx('press grid size-11 place-items-center rounded-full', onHero ? 'bg-black/8' : 'bg-surface');
  return (
    <div className="flex items-center justify-between gap-2">
      <button type="button" aria-label="Previous month" className={btn} onClick={() => setPeriod(shiftPeriod(period, -1))}><ChevronLeft size={19} aria-hidden /></button>
      <span aria-live="polite" className="text-center font-medium">{periodLabel(period, data.settings.startDay)}</span>
      <button type="button" aria-label="Next month" className={btn} onClick={() => setPeriod(shiftPeriod(period, 1))}><ChevronRight size={19} aria-hidden /></button>
    </div>
  );
}
