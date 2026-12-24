'use client';

import { Bell, CircleUserRound, GraduationCap, Languages, ShieldCheck, Vibrate, Volume2 } from 'lucide-react';
import { useMounted } from '@/lib/hooks';
import { useT, type Lang } from '@/i18n';
import { useUnread } from '@/lib/useNews';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { InstallCard } from '../home/InstallCard';
import { Group, RowLink, RowSwitch, Segmented } from '../ui/controls';
import { Screen } from '../ui/Screen';

export function SettingsScreen() {
  const { t, lang } = useT();
  const nickname = useSession((s) => s.nickname);
  const unread = useUnread();
  const { sound, vibration, set } = useSettings();
  const canBuzz = useMounted() ? 'vibrate' in navigator : true;
  return (
    <Screen title={t('settings')} back={null} wide>
      <InstallCard />
      <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
      <Group title={t('setApp')}>
        <div className="flex min-h-16 items-center gap-3 px-4 py-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-[0.625rem] bg-control"><Languages size={18} aria-hidden /></span>
          <span className="flex-1 font-medium">{t('language')}</span>
          <Segmented<Lang> label={t('language')} value={lang} onChange={(l) => set({ lang: l })} className="w-44" options={[{ value: 'he', label: 'עברית' }, { value: 'en', label: 'English' }]} />
        </div>
        <RowSwitch icon={<Volume2 size={18} aria-hidden />} title={t('sound')} checked={sound} onChange={(x) => set({ sound: x })} />
        <RowSwitch icon={<Vibrate size={18} aria-hidden />} title={t('vibration')} hint={canBuzz ? undefined : t('vibrationNone')} disabled={!canBuzz} checked={vibration && canBuzz} onChange={(x) => set({ vibration: x })} />
      </Group>
      <Group title={t('setMe')}>
        <RowLink href="/profile" icon={<CircleUserRound size={18} aria-hidden />} title={t('profile')} hint={nickname || t('profileHint')} />
        <RowLink href="/settings/privacy" icon={<ShieldCheck size={18} aria-hidden />} title={t('privacy')} hint={t('privacyHint')} />
      </Group>
      <Group title={t('setHelp')}>
        <RowLink href="/news" icon={<Bell size={18} aria-hidden />} title={t('news')} end={unread > 0 ? <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-seeker px-1.5 text-[0.875rem] font-bold text-ink"><span className="sr-only">{t('newsUnread', { n: unread })}</span><span aria-hidden>{unread}</span></span> : undefined} />
        <RowLink href="/tutorial" icon={<GraduationCap size={18} aria-hidden />} title={t('tutorial')} hint={t('tutorialHint')} />
      </Group>
      </div>
      <p className="mt-auto text-center text-[0.875rem] text-secondary">{t('about')}</p>
    </Screen>
  );
}
