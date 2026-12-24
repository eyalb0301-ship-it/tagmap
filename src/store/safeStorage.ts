import { createJSONStorage, type StateStorage } from 'zustand/middleware';

/** For private browsing or a full phone: whatever cannot be stored lasts until the page closes, and nothing breaks. */
const memory = new Map<string, string>();
export const safeStorage = {
  getItem: (k: string): string | null => {
    try {
      return localStorage.getItem(k) ?? memory.get(k) ?? null;
    } catch {
      return memory.get(k) ?? null;
    }
  },
  setItem: (k: string, v: string): void => {
    try {
      localStorage.setItem(k, v);
      memory.delete(k);
    } catch {
      memory.set(k, v);
    }
  },
  removeItem: (k: string): void => {
    memory.delete(k);
    try {
      localStorage.removeItem(k);
    } catch {
      // Nothing was stored.
    }
  },
} satisfies StateStorage;
/** The same object for every store. */
export const stored = <S>() => createJSONStorage<S>(() => safeStorage);
