'use client';

import { useCallback, useEffect, useState } from 'react';
import { safeStorage } from '@/store/safeStorage';

const KEPT = 'tagmap.community';
function kept(): { at: number; m: number } | null {
  try {
    const x = JSON.parse(safeStorage.getItem(KEPT) ?? '');
    return Number.isFinite(x?.m) && Number.isFinite(x?.at) ? x : null;
  } catch {
    return null;
  }
}

/** Metres walked by everyone on the shared journey. Asked once per visit, and not at all while the last answer is younger than `freshMs`. */
export function useCommunity(freshMs = 0) {
  const [s, set] = useState<{ m: number | null; failed: boolean }>({ m: null, failed: false });
  const load = useCallback(() => {
    const old = kept();
    set({ m: old?.m ?? null, failed: false });
    if (old && Math.abs(Date.now() - old.at) < freshMs) return;
    fetch('/api/community').then((r) => (r.ok ? r.json() : Promise.reject())).then(({ totalDistanceM: m }: { totalDistanceM: number }) => {
      safeStorage.setItem(KEPT, JSON.stringify({ at: Date.now(), m }));
      set({ m, failed: false });
    }).catch(() => set((x) => ({ ...x, failed: true })));
  }, [freshMs]);
  useEffect(load, [load]);
  return { ...s, load };
}
