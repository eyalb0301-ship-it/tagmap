'use client';

import { ButtonLink } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { useT } from '@/i18n';

export default function NotFound() {
  const { t } = useT();
  return <Screen title={t('notFound')}><ButtonLink href="/" look="primary" size="lg">{t('home')}</ButtonLink></Screen>;
}
