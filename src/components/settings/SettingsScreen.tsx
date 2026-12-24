'use client';

import { Bell, GraduationCap, Languages, ShieldCheck, Vibrate, Volume2 } from 'lucide-react';
import { useMounted } from '@/lib/hooks';
import { useT, type Lang } from '@/i18n';
import { useSettings } from '@/store/settings';
import { Group, RowLink, RowSwitch, Segmented } from '../ui/controls';
import { Screen } from '../ui/Screen';

export function SettingsScreen() {
  const { t, lang } = useT();
  const { sound, vibration, set } = useSettings();
  const canBuzz = useMounted() ? 'vibrate' in navigator : true;
  return (
    <Screen title={t('settings')}>
      <Group>
        <div className="flex min-h-16 items-center gap-3 px-4 py-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-[0.625rem] bg-control"><Languages size={18} aria-hidden /></span>
          <span className="flex-1 font-medium">{t('language')}</span>
          <Segmented<Lang> label={t('language')} value={lang} onChange={(l) => set({ lang: l })} className="w-44" options={[{ value: 'he', label: 'עברית' }, { value: 'en', label: 'English' }]} />
        </div>
      </Group>
      <Group>
        <RowSwitch icon={<Volume2 size={18} aria-hidden />} title={t('sound')} checked={sound} onChange={(x) => set({ sound: x })} />
        <RowSwitch icon={<Vibrate size={18} aria-hidden />} title={t('vibration')} hint={canBuzz ? undefined : t('vibrationNone')} disabled={!canBuzz} checked={vibration && canBuzz} onChange={(x) => set({ vibration: x })} />
      </Group>
      <Group>
        <RowLink href="/settings/privacy" icon={<ShieldCheck size={18} aria-hidden />} title={t('privacy')} />
        <RowLink href="/news" icon={<Bell size={18} aria-hidden />} title={t('news')} />
        <RowLink href="/tutorial" icon={<GraduationCap size={18} aria-hidden />} title={t('tutorial')} hint={t('tutorialHint')} />
      </Group>
      <p className="mt-auto text-center text-[0.8125rem] text-secondary">{t('about')}</p>
    </Screen>
  );
}
