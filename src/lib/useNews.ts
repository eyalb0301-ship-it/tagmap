'use client';

import { useEffect, useState } from 'react';
import { translate } from '@/i18n';
import { useSettings } from '@/store/settings';
import type { NewsItem } from './contracts';
import { NEWS } from './news';

export function useNews() {
  const [items, setItems] = useState(NEWS);
  useEffect(() => {
    let on = true;
    // Announcements are public: no account is needed, and offline readers keep the bundled ones.
    fetch('/api/news').then((r) => (r.ok ? r.json() : null)).then((x: NewsItem[] | null) => on && x?.length && setItems(x)).catch(() => {});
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
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
    void navigator.serviceWorker?.ready.then((r) =>
      r.showNotification(first.title[lang], { body: translate(lang, 'news'), icon: '/icons/icon-192.png', data: '/news', lang }));
  }, [newsReminder, first, lang]);
  return ready ? unread.length : 0;
}
