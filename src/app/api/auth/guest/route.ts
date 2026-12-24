import { createGuestLogin, issueGuest } from '@/server/auth';
import { supabaseEnv } from '@/server/env';
import { clientIp, limit, route } from '@/server/http';

export const POST = route(async (req) => {
  limit(`guest:${clientIp(req)}`, 60);
  return supabaseEnv ? createGuestLogin() : issueGuest();
});
