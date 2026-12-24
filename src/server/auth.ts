import 'server-only';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { uuid } from '@/engine';
import { store, supabaseEnv } from './env';
import { ApiError } from './http';
import { SupabaseStore } from './supabaseStore';

const g = globalThis as unknown as { __tagmapSecret?: Buffer };
const secret = () => (g.__tagmapSecret ??= randomBytes(32));
const sign = (id: string) => createHmac('sha256', secret()).update(id).digest('base64url');

/** Local mode only: an anonymous id signed by this server process. */
export function issueGuest() {
  const id = uuid();
  return { userId: id, token: `${id}.${sign(id)}` };
}

/** A Supabase account with a random login, so guests work without switching on anonymous sign-ins in the dashboard. */
export async function createGuestLogin() {
  const login = { email: `guest-${uuid()}@guest.invalid`, password: randomBytes(24).toString('base64url') };
  const { error } = await (store() as SupabaseStore).db.auth.admin.createUser({ ...login, email_confirm: true, app_metadata: { guest: true } });
  if (error) throw new Error(`Supabase: ${error.message}`);
  return login;
}

export interface User {
  id: string;
  isGuest: boolean;
}

export async function requireUser(req: Request): Promise<User> {
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token) throw new ApiError(401, 'unauthorized');

  if (supabaseEnv) {
    // Verifies the signature locally when the project uses asymmetric keys, and asks Supabase otherwise.
    const { data, error } = await (store() as SupabaseStore).db.auth.getClaims(token);
    if (error || !data?.claims.sub) throw new ApiError(401, 'unauthorized');
    const meta = data.claims.app_metadata as { guest?: boolean; providers?: string[] } | undefined;
    // A guest who later links Google or Apple gains a second provider.
    const guest = data.claims.is_anonymous === true || (meta?.guest === true && !meta.providers?.some((x) => x !== 'email'));
    return { id: data.claims.sub, isGuest: guest };
  }

  const [id, mac] = token.split('.');
  const good = Buffer.from(sign(id ?? ''));
  const given = Buffer.from(mac ?? '');
  if (good.length !== given.length || !timingSafeEqual(good, given)) throw new ApiError(401, 'unauthorized');
  return { id, isGuest: true };
}
