import { z } from 'zod';
import { configIssue, configSchema } from '@/engine';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { body, limit, route } from '@/server/http';
import { createLobby } from '@/server/service';

// The safety rules must be accepted for every match, so the acknowledgment travels with the request.
const schema = z.object({
  safetyAck: z.literal(true),
  center: z.object({ lat: z.number().min(-85).max(85), lng: z.number().min(-180).max(180) }).optional(),
  config: configSchema.refine((c) => configIssue(c) === null).optional(),
  role: z.enum(['hider', 'seeker']).optional(),
});

export const POST = route(async (req) => {
  const u = await requireUser(req);
  limit(`create:${u.id}`, 10);
  const { center, config, role } = await body(req, schema);
  return createLobby(store(), u.id, { center, config, role });
});
