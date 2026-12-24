'use client';

import { motion } from 'framer-motion';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useId, type CSSProperties, type ReactNode } from 'react';
import { DURATIONS } from '@/engine';
import { useT, type T } from '@/i18n';
import { buzz } from '@/lib/sound';
import { spring } from './motion';

/** Sliding-thumb selector. A radio group underneath, so arrows and screen readers work. */
export function Segmented<V extends string | number>({ label, value, options, onChange, className = '' }: {
  label: string;
  value: V;
  options: { value: V; label: ReactNode; tone?: 'hider' | 'seeker' }[];
  onChange: (v: V) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className={`flex rounded-full bg-control p-1 ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <label key={o.value} className="relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-full px-2 text-center text-[0.9375rem] font-semibold has-focus-visible:outline-2 has-focus-visible:outline-primary">
            <input type="radio" name={id} checked={on} onChange={() => { buzz(10); onChange(o.value); }} className="sr-only" />
            {on && (
              <motion.span layoutId={id} transition={spring} className={`absolute inset-0 rounded-full shadow-[0_2px_10px_rgba(0,0,0,.35)] ${o.tone === 'hider' ? 'bg-hider' : o.tone === 'seeker' ? 'bg-seeker' : 'bg-primary'}`} />
            )}
            <span className={`relative flex items-center gap-1.5 transition-colors ${on ? 'text-ink' : 'text-secondary'}`}>{o.label}</span>
          </label>
        );
      })}
    </div>
  );
}

/** Inset grouped list, as in iOS Settings. */
export function Group({ title, note, children, action }: { title?: string; note?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section>
      {(title || action) && (
        <div className="mb-2 flex min-h-6 items-end justify-between gap-3 px-4">
          {title && <h2 className="text-[0.9375rem] font-semibold tracking-normal text-secondary">{title}</h2>}
          {action}
        </div>
      )}
      <div className="card divide-y divide-divider overflow-hidden">{children}</div>
      {note && <p className="mt-2 px-4 text-[0.875rem] text-secondary">{note}</p>}
    </section>
  );
}

interface RowProps {
  icon?: ReactNode;
  title: ReactNode;
  hint?: ReactNode;
  end?: ReactNode;
}

function RowBody({ icon, title, hint, end }: RowProps) {
  return (
    <>
      {icon && <span className="grid size-9 shrink-0 place-items-center rounded-[0.625rem] bg-control">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        {hint && <span className="mt-0.5 block text-[0.875rem] text-secondary">{hint}</span>}
      </span>
      {end}
    </>
  );
}

const ROW = 'flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-start';

export const Row = (p: RowProps) => <div className={ROW}><RowBody {...p} /></div>;

export function RowLink({ href, ...p }: RowProps & { href: string }) {
  return (
    <Link href={href} className={`${ROW} transition-colors active:bg-white/5`}>
      <RowBody {...p} end={<>{p.end}<ChevronLeft size={18} className="shrink-0 text-tertiary ltr:rotate-180" aria-hidden /></>} />
    </Link>
  );
}

export function RowButton({ onClick, disabled, danger, ...p }: RowProps & { onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`${ROW} transition-colors active:bg-white/5 disabled:opacity-40 ${danger ? 'text-[#ff8076]' : ''}`}>
      <RowBody {...p} />
    </button>
  );
}

export function RowSwitch({ checked, onChange, disabled, ...p }: RowProps & { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`${ROW} ${disabled ? 'opacity-40' : 'cursor-pointer'} has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-primary`}>
      <RowBody
        {...p}
        end={
          <>
            <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => { buzz(10); onChange(e.target.checked); }} className="sr-only" />
            <span aria-hidden className={`flex h-[1.9375rem] w-[3.1875rem] shrink-0 items-center rounded-full p-0.5 transition-colors duration-300 ${checked ? 'justify-end bg-success' : 'justify-start bg-white/20'}`}>
              <motion.span layout transition={spring} className="size-[1.6875rem] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,.35)]" />
            </span>
          </>
        }
      />
    </label>
  );
}

export function RowSlider({ title, hint, invalid, value, min, max, step, format, onChange, disabled }: {
  /** `invalid`: id of the message that says what is wrong. */
  title: string; hint?: string; invalid?: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="px-4 pt-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="font-medium">{title}</label>
        <output htmlFor={id} className="num shrink-0 font-semibold">{format(value)}</output>
      </div>
      {hint && <p id={`${id}h`} className="mt-0.5 text-[0.875rem] text-secondary">{hint}</p>}
      <input id={id} type="range" style={{ '--p': (value - min) / (max - min || 1) } as CSSProperties} min={min} max={max} step={step} value={value} disabled={disabled} aria-valuetext={format(value)} aria-invalid={!!invalid} aria-describedby={invalid ?? (hint ? `${id}h` : undefined)} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

export function minutesText(t: T, seconds: number): string {
  const m = Math.round(seconds / 60);
  return m === 60 ? t('hour') : m > 60 ? t('hourAnd', { n: m - 60 }) : t('minutes', { n: m });
}

/** Round length as a row of choices. Players who cannot change it just see the value. */
export function RowDuration({ seconds, hint, onChange }: { seconds: number; hint?: string; onChange?: (s: number) => void }) {
  const { t } = useT();
  const m = Math.round(seconds / 60);
  return (
    <div className="grid gap-2.5 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{t('duration')}</span>
        <output className="num shrink-0 font-semibold">{minutesText(t, seconds)}</output>
      </div>
      {hint && <p className="-mt-2 text-[0.875rem] text-secondary">{hint}</p>}
      {onChange && <Segmented label={`${t('duration')}, ${t('minutes', { n: '' }).trim()}`} value={m} options={DURATIONS.map((n) => ({ value: n, label: <span className="num">{n}</span> }))} onChange={(n) => onChange(n * 60)} />}
    </div>
  );
}

export const Skeleton = ({ className }: { className: string }) => <div aria-hidden className={`animate-pulse rounded-2xl bg-control ${className}`} />;
