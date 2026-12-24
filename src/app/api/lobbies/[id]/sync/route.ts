import { z } from 'zod';
import { positionSchema, toDelta } from '@/engine';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { body, route } from '@/server/http';
import { sync } from '@/server/service';

const schema = z.object({ position: positionSchema.nullable().optional(), have: z.object({ key: z.string().max(80), event: z.number(), chat: z.number().optional() }).nullable().optional() });

/** Sends my position, returns only what my role may see. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(req);
  const { position, have } = await body(req, schema);
  return toDelta(await sync(store(), z.uuid().parse((await params).id), u.id, position ?? null), have);
});
