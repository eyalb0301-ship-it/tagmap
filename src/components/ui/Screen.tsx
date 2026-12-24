'use client';

import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useT } from '@/i18n';
import { parentOf } from '@/lib/pages';
import { spring } from './motion';

/** Page frame for everything that is not a map: back button, large title, one column. `back={null}`: a main tab, nothing to go back to. */
export function Screen({ title, back = '/', wide = false, children, aside }: { title: string; back?: string | (() => void) | null; wide?: boolean; children: ReactNode; aside?: ReactNode }) {
  const { t } = useT();
  const router = useRouter();
  const cls = 'glass grid size-11 place-items-center rounded-full';
  const icon = <ChevronRight size={22} className="ltr:rotate-180" aria-hidden />;
  return (
    <main className={`mx-auto flex min-h-dvh w-full max-w-xl flex-col px-safe pt-safe pb-safe ${wide ? 'md:max-w-4xl' : ''}`}>
      {(back !== null || aside) && <div className="flex h-14 items-center justify-between">
        {back === null ? <span /> : typeof back === 'string' ? <Link href={back} onClick={(e) => { const from = parentOf(location.pathname); if (!from || from === back || e.metaKey || e.ctrlKey) return; e.preventDefault(); router.push(from); }} aria-label={t('back')} className={cls}>{icon}</Link> : <button type="button" onClick={back} aria-label={t('back')} className={cls}>{icon}</button>}
        {aside}
      </div>}
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex flex-1 flex-col gap-6 pt-3">
        <h1 className="px-1 text-[2.125rem] font-bold">{title}</h1>
        {children}
      </motion.div>
    </main>
  );
}
