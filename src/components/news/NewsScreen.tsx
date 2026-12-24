'use client';

import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n';
import { useNews } from '@/lib/useNews';
import { useSettings } from '@/store/settings';
import { whenReady } from '@/store/ready';
import { toast } from '@/store/toasts';
import { Group, RowSwitch } from '../ui/controls';
import { Screen } from '../ui/Screen';

export function NewsScreen() {
  const { t, lang } = useT();
  const items = useNews();
  const { newsReminder, set } = useSettings();
  // Marks what was new on arrival, even though opening the inbox reads everything.
  const before = useRef<string[] | null>(null);
  const [, redraw] = useState(0);
  useEffect(() => whenReady(useSettings, () => {
    before.current ??= useSettings.getState().newsRead;
    set({ newsRead: items.map((n) => n.id) });
    redraw((n) => n + 1);
  }), [items, set]);
  return (
    <Screen title={t('news')} back="/settings">
      {items.length === 0 && <p className="text-secondary">{t('newsEmpty')}</p>}
      {items.length > 0 && <ul className="card divide-y divide-divider">
        {items.map((n) => (
          <li key={n.id} className="flex gap-3 p-4">
            <span aria-hidden className={`mt-2 size-2.5 shrink-0 rounded-full ${before.current && !before.current.includes(n.id) ? 'bg-hider' : ''}`} />
            <article>
              <h2 className="text-[1.0625rem] font-semibold tracking-normal">{n.title[lang]}</h2>
              <time dateTime={new Date(n.publishedAt).toISOString()} className="text-[0.875rem] text-secondary">{new Date(n.publishedAt).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</time>
              <p className="mt-1.5 text-secondary">{n.body[lang]}</p>
            </article>
          </li>
        ))}
      </ul>}
      <Group>
        <RowSwitch
          title={t('newsReminder')} hint={t('newsReminderHint')} checked={newsReminder}
          onChange={async (on) => {
            if (!on) return set({ newsReminder: false });
            const p = typeof Notification === 'undefined' ? 'denied' : await Notification.requestPermission();
            if (p === 'granted') set({ newsReminder: true });
            else toast(t('newsBlocked'), 'bad');
          }}
        />
      </Group>
    </Screen>
  );
}
