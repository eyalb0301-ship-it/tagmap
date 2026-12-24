'use client';

import { errorKey, useT } from '@/i18n';
import { useWalkRecorder } from '@/lib/useWalkRecorder';
import { ChatSheet } from '../chat/ChatSheet';
import { useChat } from '../chat/useChat';
import { GameScreen } from '../game/GameScreen';
import { ButtonLink } from '../ui/Button';
import { Skeleton } from '../ui/controls';
import { Screen } from '../ui/Screen';
import { Lobby } from './Lobby';
import { useOnline } from './useOnline';

export function PlayScreen({ id }: { id: string }) {
  const { t } = useT();
  const g = useOnline(id);
  const seen = g.state === 'ready' ? g.src.view : null;
  const chat = useChat(id, seen);
  useWalkRecorder(seen);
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
  const { view, clock, act } = g.src;
  const src = { ...g.src, chat: { unread: chat.unread, open: chat.show } };
  return (
    <>
      {view.status === 'setup' ? <Lobby src={src} /> : <GameScreen src={src} />}
      {/* Above both screens, so an open chat survives the start of a round. */}
      <ChatSheet open={chat.open} onClose={chat.hide} chat={chat.chat} me={view.me?.id ?? ''} clock={clock} act={act} />
    </>
  );
}
