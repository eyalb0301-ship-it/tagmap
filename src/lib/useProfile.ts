'use client';

import { useCallback, useEffect, useState } from 'react';
import { errorKey, useT } from '@/i18n';
import { toast } from '@/store/toasts';
import { onWalkReady, useWalk } from '@/store/walk';
import { api, ApiFailure, hasSession } from './api';
import type { Profile } from './contracts';

type State = { state: 'loading' } | { state: 'none' } | { state: 'error'; code: string } | { state: 'ready'; profile: Profile };

/** Profile of an existing account. Looking at a page never creates one. */
export function useProfile() {
  const { t } = useT();
  const [s, set] = useState<State>({ state: 'loading' });
  useEffect(() => {
    let on = true;
    (async () => {
      try {
        if (!(await hasSession())) return on && set({ state: 'none' });
        const profile = await api<Profile>('GET', '/api/profile');
        if (on) set({ state: 'ready', profile });
      } catch (e) {
        const f = e as ApiFailure;
        if (on) set(f.status === 401 ? { state: 'none' } : { state: 'error', code: f.code ?? 'server' });
      }
    })();
    return () => {
      on = false;
    };
  }, []);
  const update = useCallback(async (p: Partial<Pick<Profile, 'nickname' | 'optInStats' | 'optInReplays' | 'optInCommunity'>>) => {
    try {
      set({ state: 'ready', profile: await api<Profile>('PATCH', '/api/profile', p) });
      return true;
    } catch (e) {
      toast(t(errorKey((e as ApiFailure).code)), 'bad');
      return false;
    }
  }, [t]);
  const known = s.state === 'ready' ? s.profile : null;
  useEffect(() => (known ? onWalkReady(() => useWalk.getState().adopt(known)) : undefined), [known]);
  return { s, profile: s.state === 'ready' ? s.profile : null, update };
}
