import { buzz } from '@/lib/sound';

export const spring = { type: 'spring', stiffness: 380, damping: 32, mass: 0.9 } as const;
// Not opacity: a button that is disabled by its own tap would keep the dimmed look after it is enabled again.
export const press = { whileTap: { scale: 0.97, filter: 'brightness(0.88)' }, transition: spring, onTapStart: () => buzz(10) } as const;
