import { store } from '@/server/env';
import { route } from '@/server/http';

export const dynamic = 'force-dynamic';
export const GET = route(async () => ({ totalDistanceM: await store().communityDistance() }));
