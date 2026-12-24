'use client';

import { Footprints, Play, Settings, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useT, type Key } from '@/i18n';
import { tabOf, titleKey, type Tab } from '@/lib/pages';
import { useUnread } from '@/lib/useNews';

const TABS: [Tab, string, Key, LucideIcon][] = [
  ['steps', '/steps', 'steps', Footprints],
  ['settings', '/settings', 'settings', Settings],
  ['play', '/', 'startGame', Play],
];

/** Everything around a page: the browser title in the reader's language, and the bottom bar. */
export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '/';
  const tab = tabOf(path);
  useTitle(path);
  return (
    <>
      <div className={tab ? 'with-tabs' : undefined}>{children}</div>
      {tab && <TabBar tab={tab} path={path} />}
    </>
  );
}

function TabBar({ tab, path }: { tab: Tab; path: string }) {
  const { t } = useT();
  const unread = useUnread();
  return (
    <nav aria-label={t('mainNav')} className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-[#0e1116]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
      <ul className="mx-auto grid h-17 w-full max-w-lg grid-cols-3 gap-1 px-2">
        {TABS.map(([id, href, label, Icon]) => {
          const on = id === tab;
          const news = id === 'settings' && unread > 0;
          return (
            <li key={id} className="min-w-0">
              <Link
                href={href} aria-current={on ? (path === href ? 'page' : 'true') : undefined} aria-label={news ? `${t(label)}, ${t('newsUnread', { n: unread })}` : undefined}
                className={`flex h-full flex-col items-center justify-center gap-1 rounded-2xl text-center text-[0.875rem] leading-tight focus-visible:-outline-offset-2 ${on ? 'font-bold text-primary' : 'font-medium text-secondary'}`}
              >
                <span className={`relative grid h-8 w-15 place-items-center rounded-full transition-colors ${on ? 'bg-primary text-ink' : ''}`}>
                  <Icon size={21} strokeWidth={on ? 2.4 : 2} aria-hidden />
                  {news && <span aria-hidden className="absolute end-3 top-0.5 size-2.5 rounded-full border-2 border-[#0e1116] bg-seeker" />}
                </span>
                <span className="max-w-full truncate">{t(label)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Pages are built once, with Hebrew titles. The framework may write its own title late, so ours is put back whenever that happens. */
function useTitle(path: string) {
  const { t } = useT();
  const title = `${t(titleKey(path))} · TagMap`;
  useEffect(() => {
    const put = () => {
      if (document.title !== title) document.title = title;
    };
    put();
    const seen = new MutationObserver(put);
    seen.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => seen.disconnect();
  }, [title]);
}
