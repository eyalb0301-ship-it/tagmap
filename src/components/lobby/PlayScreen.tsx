'use client';

import { errorKey, useT } from '@/i18n';
import { GameScreen } from '../game/GameScreen';
import { ButtonLink } from '../ui/Button';
import { Skeleton } from '../ui/controls';
import { Screen } from '../ui/Screen';
import { Lobby } from './Lobby';
import { useOnline } from './useOnline';

export function PlayScreen({ id }: { id: string }) {
  const { t } = useT();
  const g = useOnline(id);
  if (g.state === 'gone') {
    return (
      <Screen title={g.code === 'left' ? t('loading') : t(errorKey(g.code))}>
        {g.code !== 'left' && <ButtonLink href="/" look="primary" size="lg" className="mt-auto">{t('home')}</ButtonLink>}
      </Screen>
    );
  }
  if (g.state === 'loading') {
    return <Screen title={t('lobbyTitle')}><Skeleton className="h-36" /><Skeleton className="h-52" /><Skeleton className="h-52" /></Screen>;
  }
  return g.src.view.status === 'setup' ? <Lobby src={g.src} /> : <GameScreen src={g.src} />;
}
