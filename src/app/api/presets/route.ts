import { z } from 'zod';
import { configSchema } from '@/engine';
import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { ApiError, body, route } from '@/server/http';

export const GET = route(async (req) => store().listPresets((await requireUser(req)).id));

export const POST = route(async (req) => {
  const u = await requireUser(req);
  const preset = await body(req, z.object({ name: z.string().trim().min(1).max(40), config: configSchema }));
  if ((await store().listPresets(u.id)).length >= 20) throw new ApiError(409, 'too_many_presets');
  await store().getProfile(u.id, u.isGuest);
  return store().savePreset(u.id, preset);
});

export const DELETE = route(async (req) => {
  const u = await requireUser(req);
  await store().deletePreset(u.id, z.uuid().parse(new URL(req.url).searchParams.get('id')));
});
