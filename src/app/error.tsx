'use client';

import { useT } from '@/i18n';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';

/** Shown if a screen crashes. A round lives on the server, so loading the page again returns to it. */
export default function ErrorPage() {
  const { t } = useT();
  return (
    <Screen title={t('crashTitle')}>
      <p className="-mt-2 px-1 text-[1.0625rem] text-secondary">{t('crashBody')}</p>
      <div className="mt-auto grid gap-3">
        <Button look="primary" size="lg" onClick={() => location.reload()}>{t('crashReload')}</Button>
        <ButtonLink href="/" look="outline" size="lg">{t('home')}</ButtonLink>
      </div>
    </Screen>
  );
}
