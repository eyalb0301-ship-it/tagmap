'use client';

import { useEffect, useState } from 'react';
import { translate } from '@/i18n';
import { safeStorage } from '@/store/safeStorage';
import { useSettings } from '@/store/settings';
import type { NewsItem } from './contracts';
import { NEWS } from './news';

const KEPT = 'tagmap.news';
const FRESH_MS = 3 * 3600 * 1000;
function parse(s: string | null): { at: number; items: NewsItem[] } | null {
  try {
    const x = JSON.parse(s ?? '');
    return Array.isArray(x?.items) && x.items.length ? x : null;
  } catch {
    return null;
  }
}

export function useNews() {
  const [items, setItems] = useState(NEWS);
  useEffect(() => {
    let on = true;
    const old = parse(safeStorage.getItem(KEPT));
    if (old) setItems(old.items);
    if (old && Date.now() - old.at < FRESH_MS) return;
    // Announcements are public: no account is needed, and offline readers keep the ones they have.
    fetch('/api/news').then((r) => (r.ok ? r.json() : null)).then((x: NewsItem[] | null) => {
      if (!x?.length) return;
      safeStorage.setItem(KEPT, JSON.stringify({ at: Date.now(), items: x }));
      if (on) setItems(x);
    }).catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return items;
}

export function useUnread() {
  const items = useNews();
  const { newsRead, newsReminder, lang, since } = useSettings();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const unread = since ? items.filter((n) => n.publishedAt > since && !newsRead.includes(n.id)) : [];
  const first = unread[0];
  useEffect(() => {
    // Local reminder: raised by this device when the app opens, at most once per item.
    if (!newsReminder || !first || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const key = `tagmap.reminded.${first.id}`;
    if (safeStorage.getItem(key)) return;
    safeStorage.setItem(key, '1');
    void navigator.serviceWorker?.ready.then((r) =>
      r.showNotification(first.title[lang], { body: translate(lang, 'news'), icon: '/icons/icon-192.png', data: '/news', lang }));
  }, [newsReminder, first, lang]);
  return ready ? unread.length : 0;
}
