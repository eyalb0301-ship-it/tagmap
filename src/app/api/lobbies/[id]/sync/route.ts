import { z } from 'zod';
import { positionSchema } from '@/engine';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { body, route } from '@/server/http';
import { sync } from '@/server/service';

const schema = z.object({ position: positionSchema.nullable().optional() });

/** Sends my position, returns only what my role may see. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(req);
  const { position } = await body(req, schema);
  return sync(store(), z.uuid().parse((await params).id), u.id, position ?? null);
});
