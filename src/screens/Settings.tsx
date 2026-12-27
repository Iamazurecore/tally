import { Bell, ChartNoAxesColumn, DatabaseBackup, HandCoins, Plus, Smartphone, Tags, Target } from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { importSnapshot, importTransactions, newId, resetAll, saveNotifications, saveSettings } from '../db/actions';
import { loadSnapshot } from '../db/db';
import { fromCSV, fromJSON, toCSV, toJSON } from '../lib/backup';
import { billsToICS } from '../lib/calendar';
import { diffDays, todayISO } from '../lib/dates';
import { CURRENCIES } from '../lib/money';
import type { Category, NotificationSettings, Settings as S, Snapshot, Transaction, TxType } from '../lib/types';
import { CatIcon } from '../components/icons';
import { Confirm, Sheet } from '../components/Sheet';
import { Button, Card, Field, IconButton, Note, Page, Row, Section, Segmented, Select, Switch, TextInput } from '../components/ui';
import { useApp } from '../state/app';
import { backgroundChecksActive, disableNotifications, enableNotifications, IS_PREVIEW, promptInstall, saveFile, sendTest, useInstallMode, useNotifyStatus } from '../state/platform';
import { CARRY_OPTIONS } from './Budget';

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

function InstallRow() {
  const mode = useInstallMode();
  const [help, setHelp] = useState(false);
  if (mode === 'installed' || mode === 'none') return null;
  return (
    <>
      <Section><Card rows><Row icon={Smartphone} label="Install Tally" sub="Opens full screen and works offline" chevron onClick={() => (mode === 'prompt' ? void promptInstall() : setHelp(true))} /></Card></Section>
      <AnimatePresence>{help && (
        <Sheet title="Install Tally" onClose={() => setHelp(false)}>
          <Card rows>
            {(mode === 'ios' ? ['Tap the Share button in your browser.', 'Choose Add to Home Screen.', 'Tap Add, then open Tally from its icon.']
              : ['Open your browser menu.', 'Choose Install app or Add to Home Screen.', 'Open Tally from its icon.']).map((t, i) => <p key={t} className="flex gap-3 py-3.5"><span className="num text-ink-3">{i + 1}</span>{t}</p>)}
          </Card>
          {mode === 'ios' && <Note>Entries made in the browser don't move to the Home Screen app. If you've already added some, save a backup first and import it there.</Note>}
        </Sheet>
      )}</AnimatePresence>
    </>
  );
}

export function Settings() {
  const { data, run } = useApp();
  const s = data.settings;
  const set = (p: Partial<S>) => void run(() => saveSettings(p));
  const [name, setName] = useState(s.name);
  return (
    <Page title="Settings">
      <Card rows><Field label="Your name">{(id) => <TextInput id={id} value={name} maxLength={40} placeholder="Optional" autoComplete="given-name" onChange={(e) => { setName(e.target.value); set({ name: e.target.value.trim() }); }} />}</Field></Card>
      <Section title="Your money"><Card rows>
        <Row icon={HandCoins} label="Income" to="/income" /><Row icon={Target} label="Savings goals" to="/goals" /><Row icon={ChartNoAxesColumn} label="Reports" to="/reports" /><Row icon={Tags} label="Categories" to="/settings/categories" />
      </Card></Section>
      <Section title="Preferences">
        <Segmented label="Theme" value={s.theme} onChange={(theme) => set({ theme })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]} />
        <Card rows className="mt-3">
          <Field label="Currency">{(id) => <Select id={id} value={s.currency} onChange={(currency) => set({ currency })} options={[...(CURRENCIES.some((c) => c[0] === s.currency) ? [] : [{ value: s.currency, label: s.currency }]), ...CURRENCIES.map(([c, n]) => ({ value: c as string, label: `${n} (${c})` }))]} />}</Field>
          <Field label="Month starts on">{(id) => <Select id={id} value={s.startDay} onChange={(startDay) => set({ startDay })} options={Array.from({ length: 28 }, (_, i) => ({ value: i + 1, label: `The ${ordinal(i + 1)}` }))} />}</Field>
        </Card>
        <Note>Changing currency relabels your amounts. It doesn't convert them. Set the start day to your payday if you budget from one payday to the next.</Note>
      </Section>
      <Section title="Budgeting"><Card rows>
        <Switch label="Carry leftover balance forward" sub="Adds what's left from earlier months to this month's balance" checked={s.rollBalance} onChange={(rollBalance) => set({ rollBalance })} />
        <Field label="New budgets">{(id) => <Select id={id} value={s.defaultCarryover} onChange={(defaultCarryover) => set({ defaultCarryover })} options={CARRY_OPTIONS} />}</Field>
        <Field label="Warn me at">{(id) => <Select id={id} value={s.warnAt} onChange={(warnAt) => set({ warnAt })} options={[70, 80, 90, 100].map((v) => ({ value: v, label: `${v}% of a limit` }))} />}</Field>
      </Card></Section>
      <Section><Card rows>
        <Row icon={Bell} label="Notifications" value={s.notifications.enabled ? 'On' : 'Off'} to="/settings/notifications" />
        <Row icon={DatabaseBackup} label="Backup and data" to="/settings/data" />
      </Card></Section>
      <InstallRow />
      <p className="mt-7 px-4 text-center text-xs text-pretty text-ink-3">Tally keeps records only. It never connects to a bank or moves money, and your data stays on this device.</p>
    </Page>
  );
}

export function Categories() {
  const { data, open } = useApp();
  const [type, setType] = useState<TxType>('expense');
  return (
    <Page title="Categories" back="/settings" action={<IconButton icon={Plus} label="Add category" onClick={() => open({ kind: 'category', type })} />}>
      <Segmented label="Category type" value={type} onChange={setType} options={[{ value: 'expense', label: 'Expenses' }, { value: 'income', label: 'Income' }]} />
      <Card rows className="mt-3">{data.categories.filter((c) => c.type === type).map((c) => (
        <button key={c.id} type="button" onClick={() => open({ kind: 'category', id: c.id })} className="press flex min-h-16 w-full items-center gap-3 py-2.5 text-left"><CatIcon cat={c} /><span className="flex-1 font-medium">{c.name}</span></button>
      ))}</Card>
    </Page>
  );
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function Notifications() {
  const { data, run, toast } = useApp();
  const n = data.settings.notifications;
  const status = useNotifyStatus();
  const [background, setBackground] = useState(false);
  const on = n.enabled && status === 'granted';
  useEffect(() => { void backgroundChecksActive().then(setBackground); }, [on]);
  const set = (p: Partial<NotificationSettings>) => void run(() => saveNotifications(p));
  const toggle = async (v: boolean) => {
    if (!v) return void run(disableNotifications);
    const r = await run(enableNotifications);
    if (r === 'granted') toast('Notifications are on');
    else if (r === 'denied') toast('Notifications are blocked for Tally');
  };
  const about = {
    unsupported: IS_PREVIEW ? 'Notifications only work in the installed app, not in this preview.' : "This browser can't show notifications. Calendar reminders below still work.",
    'needs-install': 'On iPhone and iPad, notifications only work from the Home Screen. Tap Share, choose Add to Home Screen, open Tally from its icon, then turn them on here.',
    denied: "You've blocked notifications for Tally. Allow them in your device or browser settings, then come back here.",
    default: 'Your device will ask for permission when you turn this on.',
    granted: on ? (background ? 'Tally checks when you open it, while it stays open, and now and then in the background.' : 'Tally checks when you open it and while it stays open. It has no server, so nothing arrives while it is closed.') : 'Permission is granted. Turn this on to start.',
  }[status];
  const exportCalendar = () => run(async () => {
    const list = data.bills;
    if (await saveFile('tally-bills.ics', 'text/calendar', billsToICS(list, data.settings))) toast('Open the file to add your bills to Calendar');
  });
  return (
    <Page title="Notifications" back="/settings">
      <Card rows>
        <Switch label="Notifications" checked={on} disabled={status === 'unsupported' || status === 'needs-install' || (status === 'denied' && !n.enabled)} onChange={toggle} />
        {on && <Row label="Send a test" chevron onClick={() => void run(sendTest)} />}
      </Card>
      <Note>{about}</Note>
      <Section title="Reminders that arrive when Tally is closed">
        <Card rows><Row label="Add bills to your calendar" sub={data.bills.length ? `${data.bills.length} repeating ${data.bills.length === 1 ? 'event' : 'events'} with alerts` : 'Add a bill first'} chevron={data.bills.length > 0} onClick={data.bills.length ? () => void exportCalendar() : undefined} /></Card>
        <Note>Your phone's calendar handles these alerts, so they work on any device. Export again after you change a bill.</Note>
      </Section>
      <fieldset disabled={!on} className={on ? '' : 'opacity-45'}>
        <Section title="Bills"><Card rows>
          <Switch label="Coming up" checked={n.upcoming} onChange={(upcoming) => set({ upcoming })} />
          <Field label="How early">{(id) => <Select id={id} value={n.leadDays} onChange={(leadDays) => set({ leadDays })} options={[1, 2, 3, 5, 7, 14].map((v) => ({ value: v, label: v === 1 ? '1 day before' : `${v} days before` }))} />}</Field>
          <Switch label="Due today" checked={n.dueToday} onChange={(dueToday) => set({ dueToday })} />
          <Switch label="Overdue" checked={n.overdue} onChange={(overdue) => set({ overdue })} />
          <Field label="Repeat overdue">{(id) => <Select id={id} value={n.overdueEvery} onChange={(overdueEvery) => set({ overdueEvery })} options={[{ value: 'once', label: 'Only once' }, { value: 'daily', label: 'Every day' }, { value: 'weekly', label: 'Every week' }]} />}</Field>
        </Card></Section>
        <Section title="Summaries"><Card rows>
          <Switch label="Weekly spending" checked={n.weekly} onChange={(weekly) => set({ weekly })} />
          <Field label="Sent on">{(id) => <Select id={id} value={n.weeklyDay} onChange={(weeklyDay) => set({ weeklyDay })} options={DAYS.map((label, value) => ({ value, label }))} />}</Field>
          <Switch label="Monthly budget" sub="On the first day of your new month" checked={n.monthly} onChange={(monthly) => set({ monthly })} />
        </Card></Section>
        <Section title="Timing and privacy"><Card rows>
          <Field label="Not before">{(id) => <TextInput id={id} type="time" value={n.time} onChange={(e) => e.target.value && set({ time: e.target.value })} />}</Field>
          <Switch label="Quiet hours" checked={n.quiet} onChange={(quiet) => set({ quiet })} />
          {n.quiet && <><Field label="From">{(id) => <TextInput id={id} type="time" value={n.quietStart} onChange={(e) => e.target.value && set({ quietStart: e.target.value })} />}</Field>
            <Field label="Until">{(id) => <TextInput id={id} type="time" value={n.quietEnd} onChange={(e) => e.target.value && set({ quietEnd: e.target.value })} />}</Field></>}
          <Switch label="Show amounts" sub="They'd be visible on your lock screen" checked={n.showAmounts} onChange={(showAmounts) => set({ showAmounts })} />
        </Card></Section>
      </fieldset>
    </Page>
  );
}

type Pending = { kind: 'json'; data: Snapshot } | { kind: 'csv'; transactions: Transaction[]; categories: Category[] };

export function DataSettings() {
  const { data, run, toast, today } = useApp();
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [resetting, setResetting] = useState(false);
  const [word, setWord] = useState('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => { void navigator.storage?.persisted?.().then(setPersisted, () => {}); }, []);

  const backup = () => run(async () => {
    const snap = await loadSnapshot();
    if (!(await saveFile(`tally-backup-${today}.json`, 'application/json', toJSON(snap)))) return;
    await saveSettings({ lastBackupAt: Date.now() });
    toast('Backup saved');
  });
  const csv = () => run(async () => { if (await saveFile(`tally-transactions-${today}.csv`, 'text/csv', toCSV(data))) toast('Spreadsheet saved'); });
  const read = async (f: File | undefined) => {
    if (!f) return;
    try {
      const text = await f.text();
      if (/\.csv$/i.test(f.name) || f.type === 'text/csv') setPending({ kind: 'csv', ...fromCSV(text, data.categories, newId) });
      else setPending({ kind: 'json', data: fromJSON(text) });
    } catch (e) {
      toast(e instanceof Error ? e.message : "This file couldn't be read.");
    } finally {
      if (file.current) file.current.value = '';
    }
  };
  const apply = async (mode: 'merge' | 'replace') => {
    const p = pending!;
    const ok = await run(async () => {
      if (p.kind === 'csv') await importTransactions(p.transactions, p.categories); else await importSnapshot(p.data, mode);
      return true;
    });
    setPending(null);
    if (ok) toast('Import finished');
  };
  const reset = async () => {
    const ok = await run(async () => { await resetAll(); return true; });
    setResetting(false); setWord('');
    if (ok) toast('Everything has been erased');
  };
  const last = data.settings.lastBackupAt;
  const ago = last ? diffDays(todayISO(new Date(last)), today) : null;
  const count = pending ? (pending.kind === 'csv' ? pending.transactions.length : pending.data.transactions.length) : 0;

  return (
    <Page title="Backup and data" back="/settings">
      <Card rows>
        <Row label="Save a backup" sub={ago === null ? 'You have no backup yet' : ago === 0 ? 'Last saved today' : `Last saved ${ago} ${ago === 1 ? 'day' : 'days'} ago`} chevron onClick={() => void backup()} />
        <Row label="Export transactions as CSV" sub="Opens in Excel, Numbers or Google Sheets" chevron onClick={() => void csv()} />
        <Row label="Import a file" sub="A backup or CSV exported from Tally" chevron onClick={() => file.current?.click()} />
      </Card>
      <input ref={file} type="file" accept=".json,.csv,application/json,text/csv" hidden aria-label="Import a file" onChange={(e) => void read(e.target.files?.[0])} />
      <Note>A backup holds everything: transactions, budgets, bills, goals, categories and settings. The CSV holds transactions only. Neither is encrypted, so keep them somewhere private.</Note>
      <Section title="On this device"><Card rows>
        <Row label="Transactions" value={data.transactions.length} />
        <Row label="Protected from automatic clean-up" value={persisted === null ? 'Unknown' : persisted ? 'Yes' : 'No'} />
      </Card>
        <Note>There's no copy anywhere else. Deleting the app or clearing browser data removes everything, so save a backup now and then.</Note></Section>
      <Button variant="danger" className="mt-7 w-full" onClick={() => setResetting(true)}>Erase all data</Button>

      <AnimatePresence>
        {resetting && (
          <Confirm title="Erase all data?" text="Every transaction, budget, bill and goal on this device is deleted. This can't be undone." action="Erase" disabled={word.trim().toLowerCase() !== 'reset'} onConfirm={reset} onClose={() => { setResetting(false); setWord(''); }}>
            <label className="mt-4 block text-center text-xs text-ink-2">Type reset to confirm
              <input value={word} onChange={(e) => setWord(e.target.value)} autoCapitalize="none" autoComplete="off" autoCorrect="off" className="mt-2 h-12 w-full rounded-2xl bg-surface text-center text-ink" />
            </label>
          </Confirm>
        )}
        {pending && (
          <Sheet title="Import" onClose={() => setPending(null)}>
            <p className="px-1 pb-4 text-ink-2">{`This file has ${count} ${count === 1 ? 'transaction' : 'transactions'}${pending.kind === 'json' ? `, ${pending.data.bills.length} bills, ${pending.data.goals.length} goals and ${pending.data.budgets.length} budgets` : pending.categories.length ? ` and ${pending.categories.length} new categories` : ''}.`}</p>
            <div className="grid gap-2.5 pb-3">
              <Button onClick={() => void apply('merge')}>Add to what's here</Button>
              {pending.kind === 'json' && <Button variant="danger" onClick={() => void apply('replace')}>Replace everything</Button>}
            </div>
            <Note>Adding updates matching entries instead of duplicating them.{pending.kind === 'json' && ' Replacing deletes what is on this device first.'}</Note>
          </Sheet>
        )}
      </AnimatePresence>
    </Page>
  );
}
