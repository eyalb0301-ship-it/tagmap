import { buzz } from '@/lib/sound';

export const spring = { type: 'spring', stiffness: 380, damping: 32, mass: 0.9 } as const;
export const press = { whileTap: { scale: 0.97, opacity: 0.88 }, transition: spring, onTapStart: () => buzz(10) } as const;
