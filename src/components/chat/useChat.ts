'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ChatNote, PlayerView } from '@/engine';
import { buzz, sfx } from '@/lib/sound';
import { useSettings } from '@/store/settings';

const NONE: ChatNote[] = [];
const watch = (cb: () => void) => {
  document.addEventListener('visibilitychange', cb);
  return () => document.removeEventListener('visibilitychange', cb);
};
const useVisible = () => useSyncExternalStore(watch, () => document.visibilityState === 'visible', () => true);

/** Remembered for this tab only, so a refresh in the middle of a game does not bring old badges back. */
const slot = (id: string) => `tagmap.chat.${id}`;
const recall = (id: string) => {
  try {
    const n = sessionStorage.getItem(slot(id));
    return n === null ? null : Number(n);
  } catch {
    return null;
  }
};

/** Open state, the unread count, and one soft sound per batch of new messages. Adds no connection: messages arrive with the game's own view. */
export function useChat(id: string, view: PlayerView | null) {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<number | null>(null);
  const visible = useVisible();
  // While nobody is looking, the list stands still.
  const shown = useRef(NONE);
  if (visible && view) shown.current = view.chat;
  const chat = shown.current;
  const me = view?.me?.id;
  const last = chat.at(-1)?.id ?? 0;
  const ready = !!view;

  useEffect(() => {
    if (!ready || !visible) return;
    // What was said before joining is history, not news.
    if (read === null) setRead(Math.min(recall(id) ?? last, last));
    else if (open && read < last) setRead(last);
  }, [id, ready, visible, open, read, last]);
  useEffect(() => {
    if (read === null) return;
    try {
      sessionStorage.setItem(slot(id), String(read));
    } catch {}
  }, [id, read]);

  const news = read === null ? [] : chat.filter((m) => m.id > read && m.kind !== 'system' && m.userId !== me);
  const newest = open ? 0 : (news.at(-1)?.id ?? 0);
  const heard = useRef(0);
  useEffect(() => {
    if (newest <= heard.current) return;
    heard.current = newest;
    if (useSettings.getState().chatMuted) return;
    sfx('message');
    buzz(40);
  }, [newest]);

  return { chat, unread: open ? 0 : news.length, open, show: useCallback(() => setOpen(true), []), hide: useCallback(() => setOpen(false), []) };
}
