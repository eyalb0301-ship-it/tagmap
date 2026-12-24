'use client';

import { useRouter } from 'next/navigation';
import type { PlayerView } from '@/engine';
import { api } from '@/lib/api';
import { locateOnce } from '@/lib/hooks';
import { useLocationAccess } from '@/store/location';
import { useSession } from '@/store/session';
import { Gate } from './Gate';

export function CreateScreen() {
  const router = useRouter();
  return (
    <Gate
      back="/"
      onReady={async () => {
        // Start the map around the host if they allowed it. Declining is fine, and is not asked about twice.
        const { access, problem } = useLocationAccess.getState();
        const center = access === 'granted' && !problem ? await locateOnce().catch(() => undefined) : undefined;
        const v = await api<PlayerView>('POST', '/api/lobbies', { safetyAck: true, center });
        useSession.getState().set({ lastLobby: v.id });
        router.replace(`/play/${v.id}`);
      }}
    />
  );
}
