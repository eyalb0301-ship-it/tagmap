'use client';

import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '@/i18n';
import { spring } from './motion';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Shown under the title. */
  note?: string;
  /** Next to the close button. */
  aside?: ReactNode;
  /** Stays put under the scrolling part. */
  footer?: ReactNode;
  /** Keeps one height and leaves the top of the screen visible. */
  compact?: boolean;
}

/** Bottom sheet: drag the grabber down, tap outside or press Escape to dismiss. */
export function Sheet(p: Props) {
  return <AnimatePresence>{p.open && <Panel {...p} />}</AnimatePresence>;
}

function Panel({ onClose, title, note, aside, footer, compact, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useDragControls();
  const id = useId();
  const { t } = useT();
  useEffect(() => {
    const d = ref.current!;
    // A real modal dialog, so focus is trapped and returned by the browser.
    if (!d.open) d.showModal();
    // Start on the title, so it is read first and no button looks chosen.
    d.querySelector('h2')?.focus();
    return () => d.close();
  }, []);
  // Phones slide the keyboard over the page, so the sheet lives in the part that is still visible.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const d = ref.current;
      // Zooming in shrinks the visible part too, and is not a keyboard.
      const hidden = vv.scale > 1.01 ? 0 : window.innerHeight - vv.height;
      const keyboard = hidden > 120;
      if (!d) return;
      d.style.height = keyboard ? `${vv.height}px` : '';
      d.style.top = keyboard ? `${vv.offsetTop}px` : '';
      d.toggleAttribute('data-keyboard', keyboard);
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="group/sheet fixed inset-0 m-0 flex size-full items-end justify-center overflow-hidden bg-transparent p-0 backdrop:bg-transparent sm:items-center"
    >
      <motion.div aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }} onClick={onClose} className={`absolute inset-0 ${compact ? 'bg-black/35' : 'bg-black/55'}`} />
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '110%' }}
        transition={spring}
        drag="y"
        dragListener={false}
        dragControls={drag}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.04, bottom: 0.9 }}
        onDragEnd={(_, i) => (i.offset.y > 110 || i.velocity.y > 600) && onClose()}
        className={`glass-strong relative flex w-full max-w-lg flex-col rounded-t-[1.75rem] sm:rounded-[1.75rem] ${compact ? 'h-[62%] group-data-keyboard/sheet:h-[97%]' : 'max-h-[88%]'}`}
      >
        <div onPointerDown={(e) => drag.start(e)} className="shrink-0 cursor-grab touch-none px-5 pt-2.5 pb-3">
          <div className="mx-auto mb-3 h-[5px] w-9 rounded-full bg-white/25" />
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 id={id} tabIndex={-1} className="text-[1.375rem] font-bold outline-none">{title}</h2>
              {note && <p className="mt-1 text-[0.9375rem] text-secondary">{note}</p>}
            </div>
            {aside}
            <button type="button" onClick={onClose} onPointerDown={(e) => e.stopPropagation()} aria-label={t('close')} className="-me-1.5 -mt-1 grid size-11 shrink-0 place-items-center">
              <span className="grid size-8 place-items-center rounded-full bg-control text-secondary"><X size={18} strokeWidth={2.5} /></span>
            </button>
          </div>
        </div>
        <div tabIndex={footer ? 0 : undefined} className={`scroll-quiet min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 ${footer ? '' : 'pb-safe'}`}>{children}</div>
        {footer && <div className="shrink-0 border-t border-divider pb-[max(0.75rem,env(safe-area-inset-bottom))] group-data-keyboard/sheet:pb-3">{footer}</div>}
      </motion.div>
    </dialog>
  );
}

/** Yes/no question for anything that cannot be undone. */
export function Confirm({ open, onClose, title, body, action, cancel, onConfirm }: { open: boolean; onClose: () => void; title: string; body?: string; action: string; cancel?: string; onConfirm: () => void }) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} title={title} note={body}>
      <div className="grid gap-2.5 pt-3">
        <button type="button" onClick={() => { onClose(); onConfirm(); }} className="min-h-13 rounded-full bg-seeker font-semibold text-ink active:opacity-80">{action}</button>
        <button type="button" onClick={onClose} className="min-h-13 rounded-full bg-control font-medium active:opacity-80">{cancel ?? t('cancel')}</button>
      </div>
    </Sheet>
  );
}
