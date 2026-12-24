'use client';

import { motion, type HTMLMotionProps } from 'framer-motion';
import NextLink from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { press } from './motion';

const LOOK = {
  primary: 'bg-primary text-ink font-semibold',
  glass: 'glass text-primary font-semibold',
  outline: 'border-[1.5px] border-white/35 text-primary font-semibold',
  control: 'bg-control text-primary font-medium',
  seeker: 'bg-seeker text-ink font-semibold',
  hider: 'bg-hider text-ink font-semibold',
  danger: 'bg-seeker-glow text-[#ff8076] font-semibold',
  plain: 'text-secondary font-medium',
} as const;
const SIZE = {
  lg: 'min-h-14 px-6 text-[1.0625rem]',
  md: 'min-h-12 px-5 text-base',
  sm: 'min-h-11 px-4 text-[0.9375rem]',
} as const;

interface Look {
  look?: keyof typeof LOOK;
  size?: keyof typeof SIZE;
  className?: string;
}
const cls = ({ look = 'control', size = 'md', className = '' }: Look) =>
  `inline-flex items-center justify-center gap-2 rounded-full select-none disabled:opacity-40 ${LOOK[look]} ${SIZE[size]} ${className}`;

export function Button({ look, size, className, children, ...p }: Look & Omit<HTMLMotionProps<'button'>, 'className' | 'children'> & { children: ReactNode }) {
  return (
    <motion.button type="button" {...press} {...p} className={cls({ look, size, className })}>
      {children}
    </motion.button>
  );
}

const MotionLink = motion.create(NextLink);

export function ButtonLink({ look, size, className, children, href, ...p }: Look & { href: string; children: ReactNode } & Pick<ComponentProps<typeof NextLink>, 'replace' | 'onClick'>) {
  return (
    <MotionLink href={href} {...press} {...p} className={cls({ look, size, className })}>
      {children}
    </MotionLink>
  );
}

/** Round floating control. The label is spoken, never optional. */
export function IconButton({ label, children, look = 'glass', className = '', ...p }: { label: string; look?: 'glass' | 'control' | 'active'; children: ReactNode; className?: string } & Omit<HTMLMotionProps<'button'>, 'className' | 'children'>) {
  const c = look === 'glass' ? 'glass' : look === 'active' ? 'bg-primary text-ink' : 'bg-control';
  return (
    <motion.button type="button" aria-label={label} title={label} {...press} {...p} className={`grid size-12 shrink-0 place-items-center rounded-full disabled:opacity-40 ${c} ${className}`}>
      {children}
    </motion.button>
  );
}
