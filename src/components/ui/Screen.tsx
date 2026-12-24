'use client';

import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useT } from '@/i18n';
import { spring } from './motion';

/** Page frame for everything that is not a map: back button, large title, one column. */
export function Screen({ title, back = '/', children, aside }: { title: string; back?: string | (() => void); children: ReactNode; aside?: ReactNode }) {
  const { t } = useT();
  const cls = 'glass grid size-11 place-items-center rounded-full';
  const icon = <ChevronRight size={22} className="ltr:rotate-180" aria-hidden />;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-safe pt-safe pb-safe">
      <div className="flex h-14 items-center justify-between">
        {typeof back === 'string' ? <Link href={back} aria-label={t('back')} className={cls}>{icon}</Link> : <button type="button" onClick={back} aria-label={t('back')} className={cls}>{icon}</button>}
        {aside}
      </div>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex flex-1 flex-col gap-6 pt-3">
        <h1 className="px-1 text-[2.125rem] font-bold">{title}</h1>
        {children}
      </motion.div>
    </main>
  );
}
