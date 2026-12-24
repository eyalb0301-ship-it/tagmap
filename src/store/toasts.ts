import { create } from 'zustand';

export type Tone = 'plain' | 'good' | 'bad';
interface Toast {
  id: number;
  text: string;
  tone: Tone;
}
let n = 0;

export const useToasts = create<{ list: Toast[]; push: (text: string, tone?: Tone) => void; drop: (id: number) => void }>((set) => ({
  list: [],
  push: (text, tone = 'plain') => {
    const id = ++n;
    // Never stack more than two over the map, and never the same message twice.
    set((s) => ({ list: [...s.list.filter((t) => t.text !== text), { id, text, tone }].slice(-2) }));
    setTimeout(() => set((s) => ({ list: s.list.filter((t) => t.id !== id) })), 3600);
  },
  drop: (id) => set((s) => ({ list: s.list.filter((t) => t.id !== id) })),
}));
export const toast = (text: string, tone?: Tone) => useToasts.getState().push(text, tone);
