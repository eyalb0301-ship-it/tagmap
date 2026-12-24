import { z } from 'zod';
import { positionSchema, toDelta } from '@/engine';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { body, route } from '@/server/http';
import { haveSchema } from '@/server/schema';
import { sync } from '@/server/service';

const schema = z.object({ position: positionSchema.nullable().optional(), have: haveSchema.nullable().optional(), hidden: z.boolean().optional() });

/** Sends my position, returns only what my role may see. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(req);
  const { position, have, hidden } = await body(req, schema);
  return toDelta(await sync(store(), z.uuid().parse((await params).id), u.id, position ?? null, hidden), have);
});
