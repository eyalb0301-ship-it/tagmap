'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PowerupType } from '@/engine';
import { useT, type Key } from '@/i18n';
import { POWERUP_UI } from '../game/powerups';
import { Button, ButtonLink } from '../ui/Button';
import { spring } from '../ui/motion';
import { Screen } from '../ui/Screen';
import { Scene } from './art';

const LAST = 8;

export function TutorialScreen() {
  const { t, dir } = useT();
  const [[step, way], go] = useState<[number, number]>([0, 1]);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const to = (n: number) => {
    if (n < 0 || n > LAST) return;
    moved.current = true;
    go([n, n > step ? 1 : -1]);
  };
  // Lessons advance in reading direction, for arrows and swipes alike.
  const fwd = dir === 'rtl' ? -1 : 1;
  useEffect(() => {
    if (moved.current) heading.current?.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') to(step + fwd);
      if (e.key === 'ArrowLeft') to(step - fwd);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  return (
    <Screen title={t('tutorial')} aside={<span className="num text-[0.9375rem] font-medium text-secondary">{t('tutStep', { n: step + 1 })}</span>}>
      <motion.div
        className="flex flex-1 touch-pan-y flex-col gap-6 overflow-hidden"
        onPanEnd={(_, i) => Math.abs(i.offset.x) > 50 && Math.abs(i.offset.x) > Math.abs(i.offset.y) && to(step - Math.sign(i.offset.x) * fwd)}
      >
        <AnimatePresence mode="popLayout" initial={false} custom={way}>
          <motion.section
            key={step} initial={{ opacity: 0, x: way * fwd * 60 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: way * fwd * -60 }} transition={spring}
            className="flex flex-col gap-6"
          >
            <div className="card aspect-[320/220] overflow-hidden bg-[#12151a]"><Scene step={step} /></div>
            <div className="px-1">
              <h2 ref={heading} tabIndex={-1} className="text-[1.625rem] font-bold outline-none">{t(`tut${step + 1}t` as Key)}</h2>
              <p className="mt-2 text-[1.0625rem] leading-relaxed text-secondary">{t(`tut${step + 1}b` as Key)}</p>
              {step === 7 && (
                <ul className="mt-4 grid gap-3">
                  {(Object.keys(POWERUP_UI) as PowerupType[]).map((p) => {
                    const ui = POWERUP_UI[p];
                    return (
                      <li key={p} className="flex items-start gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-powerup/22 text-[#dba6ff]"><ui.icon size={20} aria-hidden /></span>
                        <span><span className="block font-semibold">{t(ui.name)}</span><span className="text-[0.9375rem] text-secondary">{t(ui.text)}</span></span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.section>
        </AnimatePresence>
      </motion.div>
      <div className="sticky bottom-0 -mx-4 grid gap-4 bg-linear-to-t from-canvas from-85% to-transparent px-4 pt-6 pb-safe">
        <div aria-hidden className="flex justify-center gap-1.5">
          {Array.from({ length: 9 }, (_, i) => <motion.span key={i} animate={{ width: i === step ? 24 : 7 }} transition={spring} className={`h-[7px] rounded-full ${i === step ? 'bg-primary' : 'bg-white/25'}`} />)}
        </div>
        <div className="grid grid-cols-[1fr_2fr] gap-2.5">
          <Button size="lg" disabled={step === 0} onClick={() => to(step - 1)}>{t('prev')}</Button>
          {step === LAST
            ? <ButtonLink href="/" look="primary" size="lg">{t('tutFinish')}</ButtonLink>
            : <Button look="primary" size="lg" onClick={() => to(step + 1)}>{t('next')}<ArrowRight size={20} className="rtl:rotate-180" aria-hidden /></Button>}
        </div>
      </div>
    </Screen>
  );
}
