import { z } from 'zod';
import { actionSchema, positionSchema, toDelta } from '@/engine';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { body, limit, route } from '@/server/http';
import { haveSchema } from '@/server/schema';
import { perform } from '@/server/service';

const schema = z.object({ action: actionSchema, position: positionSchema.optional(), have: haveSchema.optional() });

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(req);
  limit(`act:${u.id}`, 240);
  const { action, position, have } = await body(req, schema);
  const v = await perform(store(), z.uuid().parse((await params).id), u.id, action, position);
  return v && toDelta(v, have);
});
