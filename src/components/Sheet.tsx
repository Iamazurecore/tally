import { usePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type FormEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton } from './ui';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const KEYBOARD_MIN = 80;

/**
 * Bottom sheet on phones, centred panel on larger screens. Built on <dialog>, so focus stays
 * inside it and the page behind can't be reached.
 *
 * Opening is a CSS animation and closing uses the Web Animations API. Both move only `translate`
 * and `opacity`, which the graphics chip handles, so they stay smooth while React is busy.
 */
export function Sheet({ title, onClose, onSubmit, submitLabel, footer, children, small }: {
  title: string; onClose: () => void; onSubmit?: () => void; submitLabel?: string; footer?: ReactNode; children: ReactNode; small?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const [present, remove] = usePresence();
  const slides = () => !small && !matchMedia('(min-width: 768px)').matches;

  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    // On touch screens, focusing a field here would raise the keyboard halfway through the slide.
    const field = matchMedia('(pointer: fine)').matches ? d.querySelector<HTMLElement>('[data-autofocus]') : null;
    (field ?? panel.current)?.focus({ preventScroll: true });
    document.documentElement.style.overflow = 'hidden';
    return () => {
      d.close();
      if (!document.querySelector('dialog[open]')) document.documentElement.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    if (present) return;
    const quick = reducedMotion();
    const timing: KeyframeAnimationOptions = { duration: quick ? 1 : 220, easing: 'cubic-bezier(0.4, 0, 0.8, 0.4)', fill: 'forwards' };
    scrim.current?.animate({ opacity: 0 }, timing);
    const exit = panel.current?.animate(slides() ? { translate: '0 100%' } : { opacity: 0 }, timing);
    // A timer backs up the event, which never fires if the app is sent to the background.
    const timer = setTimeout(remove, 300);
    if (exit) exit.onfinish = remove;
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the sheet starts closing
  }, [present]);

  // iOS never resizes the page for its keyboard. It covers the bottom and may pan the view upwards,
  // so the sheet has to be placed inside the part that is actually visible.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const el = stage.current;
      if (!el || !ref.current) return;
      const open = vv.scale < 1.05 && ref.current.clientHeight - vv.height > KEYBOARD_MIN;
      const was = el.hasAttribute('data-keyboard');
      el.style.top = open ? `${vv.offsetTop}px` : '';
      el.style.height = open ? `${vv.height}px` : '';
      el.toggleAttribute('data-keyboard', open);
      const field = document.activeElement;
      if (open && !was && field?.closest('dialog')) field.scrollIntoView({ block: 'nearest' });
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, []);

  const drag = useRef<{ y: number; at: number; dy: number } | null>(null);
  const dragStart = (e: PointerEvent<HTMLDivElement>) => {
    if (!slides() || (e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, at: e.timeStamp, dy: 0 };
  };
  const dragMove = (e: PointerEvent) => {
    if (!drag.current || !panel.current) return;
    drag.current.dy = Math.max(0, e.clientY - drag.current.y);
    panel.current.style.translate = `0 ${drag.current.dy}px`;
  };
  const dragEnd = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !panel.current) return;
    if (e.type !== 'pointercancel' && (d.dy > 110 || (d.dy > 24 && d.dy / (e.timeStamp - d.at) > 0.6))) return onClose();
    panel.current.style.translate = '';
    if (d.dy) panel.current.animate({ translate: [`0 ${d.dy}px`, '0 0'] }, { duration: reducedMotion() ? 1 : 220, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  };

  const submit = (e: FormEvent) => { e.preventDefault(); e.stopPropagation(); if (present) onSubmit?.(); };

  // Portalled because a sheet can open from inside another sheet's form, and HTML forms can't nest.
  // It must clip, not hide: a hidden overflow can still be scrolled by the browser, and showModal() does
  // exactly that to reach the first button while the sheet is below the screen, which cancels the slide.
  return createPortal(
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      className="fixed inset-0 m-0 h-full w-full overflow-clip border-0 bg-transparent p-0 backdrop:bg-transparent">
      <div ref={scrim} className="sheet-scrim absolute inset-0 touch-none" onClick={onClose} />
      <div ref={stage} className={`group pointer-events-none absolute inset-x-0 top-0 flex h-full justify-center md:items-center ${small ? 'items-center px-5' : 'items-end'}`}>
        <div ref={panel} data-panel tabIndex={-1}
          className={`${small ? 'sheet-fade' : 'sheet-slide'} pointer-events-auto flex max-h-[calc(100%-env(safe-area-inset-top)-12px)] w-full flex-col bg-bg outline-none group-data-keyboard:max-h-[calc(100%-8px)] md:max-h-[88%] md:rounded-[28px] ${small ? 'max-w-[380px] rounded-[28px]' : 'max-w-[520px] rounded-t-[28px]'}`}>
          <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd} className="relative shrink-0 touch-none px-4 pt-2.5 pb-2 md:touch-auto">
              {!small && <span aria-hidden className="mx-auto mb-2 block h-[5px] w-9 rounded-full bg-raised md:invisible" />}
              <div className="flex items-center justify-between">
                <span className="w-11" />
                <h2 className="text-base font-semibold tracking-[-0.015em]">{title}</h2>
                <IconButton icon={X} label="Close" onClick={onClose} />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pt-1 pb-4">{children}</div>
            {(submitLabel || footer) && (
              <div className={`flex shrink-0 gap-2.5 px-4 pt-2 group-data-keyboard:pb-3 ${small ? 'pb-4' : 'pb-[max(16px,env(safe-area-inset-bottom))]'}`}>
                {footer}
                {submitLabel && <Button type="submit" className="flex-1">{submitLabel}</Button>}
              </div>
            )}
          </form>
        </div>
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
