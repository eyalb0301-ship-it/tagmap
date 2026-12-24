'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useToasts } from '@/store/toasts';
import { spring } from './motion';

const DOT = { plain: 'bg-secondary', good: 'bg-success', bad: 'bg-seeker' };

/** Messages outside a live round. During one, the status island takes over. */
export function Toaster() {
  const list = useToasts((s) => s.list);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-50 flex flex-col items-center gap-2 px-safe pt-safe">
      <AnimatePresence>
        {list.map((x) => (
          <motion.p key={x.id} layout initial={{ y: -60, opacity: 0, scale: 0.92 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -40, opacity: 0, scale: 0.95 }} transition={spring} className="glass-strong flex max-w-sm items-center gap-2.5 rounded-full px-5 py-3 text-[0.9375rem] font-medium">
            <span className={`size-2 shrink-0 rounded-full ${DOT[x.tone]}`} />
            {x.text}
          </motion.p>
        ))}
      </AnimatePresence>
    </div>
  );
}
