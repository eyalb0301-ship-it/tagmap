import { z } from 'zod';
import { actionSchema, toDelta } from '@/engine';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { body, limit, route } from '@/server/http';
import { perform } from '@/server/service';

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const u = await requireUser(req);
  limit(`act:${u.id}`, 240);
  const v = await perform(store(), z.uuid().parse((await params).id), u.id, await body(req, actionSchema));
  return v && toDelta(v);
});
