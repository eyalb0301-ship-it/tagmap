'use client';

import { Footprints, Play, Settings, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useT, type Key } from '@/i18n';
import { arrivedAt, tabOf, titleKey, type Tab } from '@/lib/pages';

const TABS: [Tab, string, Key, LucideIcon][] = [
  ['steps', '/steps', 'steps', Footprints],
  ['play', '/', 'startGame', Play],
  ['settings', '/settings', 'settings', Settings],
];

/** Everything around a page: the browser title in the reader's language, and the bottom bar. */
export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '/';
  const tab = tabOf(path);
  useTitle(path);
  useEffect(() => arrivedAt(path), [path]);
  return (
    <>
      <div className={tab ? 'with-tabs' : undefined}>{children}</div>
      {tab && <TabBar tab={tab} path={path} />}
    </>
  );
}

function TabBar({ tab, path }: { tab: Tab; path: string }) {
  const { t } = useT();
  return (
    <nav aria-label={t('mainNav')} className="pointer-events-none fixed inset-x-0 bottom-0 z-30 bg-linear-to-t from-canvas from-75% to-transparent px-safe pt-3 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      <ul className="pointer-events-auto mx-auto grid h-16 w-full max-w-md grid-cols-3 rounded-full border border-hairline bg-elevated p-1 shadow-[inset_0_1px_0_rgba(255,255,255,.06),0_8px_24px_rgba(0,0,0,.45)]">
        {TABS.map(([id, href, label, Icon]) => {
          const on = id === tab;
          return (
            <li key={id} className="min-w-0">
              <Link href={href} aria-current={on ? (path === href ? 'page' : 'true') : undefined} className={`flex h-full flex-col items-center justify-center gap-0.5 rounded-full text-center text-[0.875rem] leading-tight focus-visible:-outline-offset-2 ${on ? 'font-bold text-primary' : 'font-medium text-secondary'}`}>
                <Icon size={21} strokeWidth={on ? 2.5 : 2} aria-hidden />
                <span className="max-w-full truncate">{t(label)}</span>
                <span aria-hidden className={`mt-0.5 h-[3px] w-7 rounded-full ${on ? 'bg-hider' : ''}`} />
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
