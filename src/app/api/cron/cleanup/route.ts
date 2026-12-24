import { store } from '@/server/env';
import { ApiError, route } from '@/server/http';

export const dynamic = 'force-dynamic';

/** Deletes lobbies idle for 24 hours and expired replay samples. Vercel Cron sends the secret by itself. */
export const GET = route(async (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) throw new ApiError(401, 'unauthorized');
  return store().cleanup();
});
