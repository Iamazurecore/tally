import { motion, useDragControls, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton } from './ui';

function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
  }, []);
  return inset > 80 ? inset : 0;
}

/**
 * Bottom sheet on phones, centred panel on larger screens. Built on <dialog>, so focus stays
 * inside it and the page behind can't be reached.
 */
export function Sheet({ title, onClose, onSubmit, submitLabel, footer, children, small }: {
  title: string; onClose: () => void; onSubmit?: () => void; submitLabel?: string; footer?: ReactNode; children: ReactNode; small?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useDragControls();
  const reduced = useReducedMotion();
  const keyboard = useKeyboardInset();
  const wide = matchMedia('(min-width: 768px)').matches;
  const hidden = wide || small ? { y: 16, opacity: 0 } : { y: '100%', opacity: 1 };

  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    (d.querySelector<HTMLElement>('[data-autofocus]') ?? d.querySelector<HTMLElement>('[data-panel]'))?.focus({ preventScroll: true });
    document.documentElement.style.overflow = 'hidden';
    return () => {
      d.close();
      if (!document.querySelector('dialog[open]')) document.documentElement.style.overflow = '';
    };
  }, []);

  const submit = (e: FormEvent) => { e.preventDefault(); e.stopPropagation(); onSubmit?.(); };

  // Portalled because a sheet can open from inside another sheet's form, and HTML forms can't nest.
  return createPortal(
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      className="fixed inset-0 m-0 h-full w-full overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent">
      <motion.div className="absolute inset-0" style={{ background: 'var(--scrim)' }} onClick={onClose}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
      <div className={`pointer-events-none absolute inset-0 flex justify-center md:items-center ${small ? 'items-center px-5' : 'items-end'}`} style={{ paddingBottom: keyboard }}>
        <motion.div data-panel tabIndex={-1} drag={wide || small ? false : 'y'} dragControls={drag} dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }}
          onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) onClose(); }}
          initial={reduced ? { opacity: 0 } : hidden} animate={{ y: 0, opacity: 1 }} exit={reduced ? { opacity: 0 } : hidden}
          transition={reduced ? { duration: 0.12 } : { type: 'spring', stiffness: 420, damping: 40, mass: 0.9 }}
          className={`pointer-events-auto flex max-h-[calc(100%-env(safe-area-inset-top)-12px)] w-full flex-col bg-bg outline-none md:max-h-[88%] md:rounded-[28px] ${small ? 'max-w-[380px] rounded-[28px]' : 'max-w-[520px] rounded-t-[28px]'}`}>
          <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('button')) drag.start(e); }} className="relative shrink-0 touch-none px-4 pt-2.5 pb-2 md:touch-auto">
              {!small && <span aria-hidden className="mx-auto mb-2 block h-[5px] w-9 rounded-full bg-raised md:invisible" />}
              <div className="flex items-center justify-between">
                <span className="w-11" />
                <h2 className="text-base font-semibold tracking-[-0.015em]">{title}</h2>
                <IconButton icon={X} label="Close" onClick={onClose} />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 pb-4">{children}</div>
            {(submitLabel || footer) && (
              <div className="flex shrink-0 gap-2.5 px-4 pt-2" style={{ paddingBottom: small || keyboard ? 16 : 'max(16px, env(safe-area-inset-bottom))' }}>
                {footer}
                {submitLabel && <Button type="submit" className="flex-1">{submitLabel}</Button>}
              </div>
            )}
          </form>
        </motion.div>
      </div>
    </dialog>,
    document.body,
  );
}

export function Confirm({ title, text, action, onConfirm, onClose, children, disabled }: {
  disabled?: boolean; title: string; text: string; action: string; onConfirm: () => void; onClose: () => void; children?: ReactNode;
}) {
  return (
    <Sheet small title={title} onClose={onClose} footer={<>
      <Button variant="quiet" className="flex-1" onClick={onClose}>Cancel</Button>
      <Button variant="danger" disabled={disabled} className="flex-1" onClick={onConfirm}>{action}</Button>
    </>}>
      <p className="px-1 text-center text-ink-2">{text}</p>
      {children}
    </Sheet>
  );
}
