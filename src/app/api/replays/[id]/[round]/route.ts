import { z } from 'zod';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { ApiError, route } from '@/server/http';

type C = { params: Promise<{ id: string; round: string }> };
const key = async (c: C) => z.object({ id: z.uuid(), round: z.coerce.number().int().min(1) }).parse(await c.params);

export const GET = route(async (req, c: C) => {
  const u = await requireUser(req);
  const { id, round } = await key(c);
  const r = await store().getReplay(u.id, id, round);
  if (!r) throw new ApiError(404, 'replay_gone');
  return r;
});

/** "Erase my route for everyone" */
export const DELETE = route(async (req, c: C) => {
  const u = await requireUser(req);
  const { id, round } = await key(c);
  await store().eraseRoutes(u.id, id, round);
});
