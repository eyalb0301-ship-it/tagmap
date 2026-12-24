import { z } from 'zod';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { body, clientIp, limit, route } from '@/server/http';
import { joinLobby } from '@/server/service';

const schema = z.object({ safetyAck: z.literal(true), code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/) });

export const POST = route(async (req) => {
  const u = await requireUser(req);
  limit(`join:${u.id}`, 10);
  limit(`join-ip:${clientIp(req)}`, 60);
  const { code } = await body(req, schema);
  return joinLobby(store(), u.id, code);
});
