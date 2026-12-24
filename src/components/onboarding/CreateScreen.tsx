'use client';

import { useRouter } from 'next/navigation';
import type { PlayerView } from '@/engine';
import { api } from '@/lib/api';
import { locateOnce } from '@/lib/hooks';
import { useSession } from '@/store/session';
import { Gate } from './Gate';

export function CreateScreen() {
  const router = useRouter();
  return (
    <Gate
      back="/"
      onReady={async () => {
        // Start the map around the host when they allow it. Declining is fine: the area can be set by hand.
        const center = await locateOnce().catch(() => undefined);
        const v = await api<PlayerView>('POST', '/api/lobbies', { safetyAck: true, center });
        useSession.getState().set({ lastLobby: v.id });
        router.replace(`/play/${v.id}`);
      }}
    />
  );
}
