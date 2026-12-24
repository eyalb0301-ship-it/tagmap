import { requireUser } from '@/server/auth';
import { store } from '@/server/env';
import { route } from '@/server/http';
import { deleteAccount } from '@/server/service';

/** "Download my data" */
export const GET = route(async (req) => {
  const u = await requireUser(req);
  return { exportedAt: new Date().toISOString(), userId: u.id, data: await store().exportPlayer(u.id) };
});

/** "Delete my account and data" */
export const DELETE = route(async (req) => {
  const u = await requireUser(req);
  await deleteAccount(store(), u.id);
});
