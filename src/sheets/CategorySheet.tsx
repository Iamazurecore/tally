import { useState } from 'react';
import { deleteCategory, saveCategory } from '../db/actions';
import { COLORS, LOCKED_IDS } from '../lib/defaults';
import type { TxType } from '../lib/types';
import { CatIcon, hue, ICONS } from '../components/icons';
import { Confirm, Sheet } from '../components/Sheet';
import { Button, Card, cx, Field, TextInput } from '../components/ui';
import { useApp, useRunOnce } from '../state/app';
import { AnimatePresence } from 'framer-motion';

export function CategorySheet({ id, type: startType = 'expense', onClose, onSaved }: { id?: string; type?: TxType; onClose: () => void; onSaved?: (id: string) => void }) {
  const { data, toast } = useApp();
  const run = useRunOnce();
  const [old] = useState(() => data.categories.find((c) => c.id === id));
  const type = old?.type ?? startType;
  const [name, setName] = useState(old?.name ?? '');
  const [icon, setIcon] = useState(old?.icon ?? 'tag');
  const [color, setColor] = useState(old?.color ?? 'mist');
  const [tried, setTried] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const clean = name.trim();
  const error = !clean ? 'Give it a name.'
    : data.categories.some((c) => c.id !== id && c.type === type && c.name.toLowerCase() === clean.toLowerCase()) ? 'You already have one with this name.' : null;

  const save = async () => {
    setTried(true);
    if (error) return;
    const saved = await run(() => saveCategory({ ...(old && { id: old.id }), type, name: clean, icon, color }));
    if (!saved) return;
    onSaved?.(saved);
    onClose();
  };
  const remove = async () => {
    const ok = await run(async () => { await deleteCategory(old!.id); return true; });
    setConfirming(false);
    if (ok) { onClose(); toast(`${old!.name} deleted`); }
  };
  const noun = type === 'income' ? 'source' : 'category';

  return (
    <Sheet title={old ? `Edit ${noun}` : `New ${noun}`} onClose={onClose} onSubmit={save} submitLabel="Save"
      footer={old && !LOCKED_IDS.has(old.id) && <Button variant="danger" onClick={() => setConfirming(true)}>Delete</Button>}>
      <div className="flex justify-center pt-2 pb-5"><CatIcon cat={{ icon, color }} size={72} /></div>
      <Card rows><Field label="Name" error={tried ? error : null}>{(fid) => <TextInput id={fid} data-autofocus={!old || undefined} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />}</Field></Card>
      <h3 className="mt-5 mb-2 px-1 text-xs text-ink-2">Colour</h3>
      <div role="group" aria-label="Colour" className="grid grid-cols-5 gap-1">
        {COLORS.map((c) => (
          <button key={c} type="button" aria-label={c} aria-pressed={c === color} onClick={() => setColor(c)} className="press grid h-12 place-items-center rounded-2xl">
            <span className={cx('size-7 rounded-full', c === color && 'outline-2 outline-offset-3 outline-ink')} style={{ background: hue(c) }} />
          </button>
        ))}
      </div>
      <h3 className="mt-5 mb-2 px-1 text-xs text-ink-2">Icon</h3>
      <div role="group" aria-label="Icon" className="grid grid-cols-6 gap-1">
        {Object.entries(ICONS).map(([k, Icon]) => (
          <button key={k} type="button" aria-label={k.replace(/-/g, ' ')} aria-pressed={k === icon} onClick={() => setIcon(k)} className={cx('press grid h-12 place-items-center rounded-2xl', k === icon ? 'bg-raised text-ink' : 'text-ink-2')}>
            <Icon size={20} strokeWidth={1.8} aria-hidden />
          </button>
        ))}
      </div>
      <AnimatePresence>
        {confirming && <Confirm title={`Delete ${old!.name}?`} text="Its transactions, bills and budget limits move to Other. This can't be undone." action="Delete" onConfirm={remove} onClose={() => setConfirming(false)} />}
      </AnimatePresence>
    </Sheet>
  );
}
