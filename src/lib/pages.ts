import type { Metadata } from 'next';
import { dict, type Key } from '@/i18n/dict';

/** One name per page, for the browser title in either language. */
const TITLES: [RegExp, Key][] = [
  [/^\/$/, 'startGame'], [/^\/steps$/, 'steps'], [/^\/settings$/, 'settings'], [/^\/settings\/privacy$/, 'privacy'],
  [/^\/create$/, 'createGame'], [/^\/join$/, 'joinGame'], [/^\/play\//, 'game'], [/^\/profile$/, 'profile'],
  [/^\/journey$/, 'journey'], [/^\/news$/, 'news'], [/^\/replays$/, 'replays'], [/^\/replays\/view$/, 'replay'],
  [/^\/tutorial$/, 'tutorial'], [/^\/demo$/, 'demoTitle'],
];
export const titleKey = (path: string): Key => TITLES.find(([r]) => r.test(path))?.[1] ?? 'notFound';

/** What the server sends, before the reader's language is known. */
export const pageMeta = (path: string): Metadata => ({ title: dict[titleKey(path)][0] });

export type Tab = 'steps' | 'settings' | 'play';
/** Which bottom tab a page belongs to. Null: a full-screen page without the bar, like the map. */
export function tabOf(path: string): Tab | null {
  if (path === '/' || path === '/create' || path === '/join') return 'play';
  if (/^\/(steps|journey|replays)$/.test(path)) return 'steps';
  if (/^\/(settings|settings\/privacy|profile|news)$/.test(path)) return 'settings';
  return null;
}

/** Pages opened from more than one place. Going back leads to the one it was opened from. */
const PARENTS: Record<string, string[]> = { '/news': ['/', '/settings'], '/journey': ['/', '/steps'] };
const cameFrom = new Map<string, string>();
let last: string | null = null;
export function arrivedAt(path: string) {
  if (last && PARENTS[path]?.includes(last)) cameFrom.set(path, last);
  last = path;
}
export const parentOf = (path: string) => cameFrom.get(path);
