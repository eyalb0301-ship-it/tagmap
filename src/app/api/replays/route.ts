import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { route } from '@/server/http';

export const GET = route(async (req) => store().listReplays((await requireUser(req)).id));
/** Erase every route I ever recorded. */
export const DELETE = route(async (req) => store().eraseRoutes((await requireUser(req)).id));
