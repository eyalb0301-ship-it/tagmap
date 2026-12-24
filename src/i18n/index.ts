import { useCallback } from 'react';
import { useSettings } from '@/store/settings';
import { dict, type Key, type Lang } from './dict';

export type { Key, Lang };
export type Params = Record<string, string | number>;
export type T = (key: Key, params?: Params) => string;

export function translate(lang: Lang, key: Key, params?: Params): string {
  const s: string = dict[key][lang === 'he' ? 0 : 1];
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => String(params[k] ?? m)) : s;
}

export function useT() {
  const lang = useSettings((s) => s.lang);
  const t: T = useCallback((key, params) => translate(lang, key, params), [lang]);
  return { t, lang, dir: lang === 'he' ? ('rtl' as const) : ('ltr' as const) };
}

/** Error code from the engine or API → message. */
export const errorKey = (code: string): Key => (`err_${code}` in dict ? (`err_${code}` as Key) : 'err_server');

export function formatDistance(t: T, m: number): string {
  if (m < 1000) return t('meters', { n: Math.round(m) });
  const km = m / 1000;
  return t('km', { n: (km < 100 ? km.toFixed(1) : Math.round(km).toLocaleString('en-US')) });
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
