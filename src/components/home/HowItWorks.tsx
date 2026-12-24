'use client';

import { Eye } from 'lucide-react';
import { useT, type Key } from '@/i18n';
import { ButtonLink } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { Scene } from '../tutorial/art';

/** [tutorial scene, title, text]. Ten seconds, no location and no account. */
const STEPS: [number, Key, Key][] = [[0, 'how1t', 'how1b'], [3, 'how2t', 'how2b'], [4, 'how3t', 'how3b']];

export function HowItWorks({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t('howTitle')}>
      <ol className="grid gap-3 pt-2 pb-5">
        {STEPS.map(([scene, title, body], i) => (
          <li key={title} className="flex items-center gap-4">
            <div className="aspect-[320/220] w-32 shrink-0 overflow-hidden rounded-2xl border border-divider bg-[#12151a]"><Scene step={scene} /></div>
            <div className="min-w-0">
              <h3 className="text-[1.0625rem] font-bold tracking-normal"><span className="num">{i + 1}.</span> {t(title)}</h3>
              <p className="mt-1 text-[0.9375rem] text-secondary">{t(body)}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mb-5 flex items-start gap-3 rounded-2xl bg-control p-4 text-[0.9375rem] font-medium"><Eye size={20} className="mt-px shrink-0 text-hider" aria-hidden />{t('whoSees')}</p>
      <ButtonLink href="/tutorial" className="w-full">{t('howMore')}</ButtonLink>
    </Sheet>
  );
}
