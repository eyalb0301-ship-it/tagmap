/** Browser → API. Handles both identities: a Supabase session, or a local guest token. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { safeStorage } from '@/store/safeStorage';
import type { ServerInfo } from './contracts';

export class ApiFailure extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

const TOKEN = 'tagmap.guest';
let info: Promise<ServerInfo> | null = null;
let supabase: Promise<SupabaseClient> | null = null;

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch {
    throw new ApiFailure('offline', 0);
  }
}

async function parse<T>(res: Response): Promise<T> {
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiFailure(json?.error ?? 'server', res.status);
  return json as T;
}

export function serverInfo(): Promise<ServerInfo> {
  info ??= call('/api/config').then((r) => parse<ServerInfo>(r)).catch((e) => {
    info = null;
    throw e;
  });
  return info;
}

export async function getSupabase(): Promise<SupabaseClient | null> {
  const s = await serverInfo();
  if (s.mode !== 'supabase') return null;
  supabase ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(s.supabaseUrl!, s.supabaseAnonKey!, { auth: { flowType: 'pkce', detectSessionInUrl: true } }));
  return supabase;
}

let newLogin: Promise<string> | null = null;

async function newGuest(db: SupabaseClient): Promise<string> {
  const login = await parse<{ email: string; password: string }>(await call('/api/auth/guest', { method: 'POST' }));
  const { data, error } = await db.auth.signInWithPassword(login);
  if (error || !data.session) throw new ApiFailure('server', 500);
  return data.session.access_token;
}

/** `create: false` returns null instead of opening an account, so just browsing leaves no trace on the server. */
async function token(create: boolean): Promise<string | null> {
  const db = await getSupabase();
  if (db) {
    const { data } = await db.auth.getSession();
    if (data.session) return data.session.access_token;
    if (!create) return null;
    newLogin ??= newGuest(db).finally(() => (newLogin = null));
    return newLogin;
  }
  const saved = safeStorage.getItem(TOKEN);
  if (saved || !create) return saved;
  const guest = await parse<{ token: string }>(await call('/api/auth/guest', { method: 'POST' }));
  safeStorage.setItem(TOKEN, guest.token);
  return guest.token;
}

export const hasSession = async () => (await token(false).catch(() => null)) !== null;

export async function forgetSession() {
  safeStorage.removeItem(TOKEN);
  const db = await getSupabase().catch(() => null);
  await db?.auth.signOut({ scope: 'local' }).catch(() => {});
}

export async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, data?: unknown): Promise<T> {
  const t = await token(true);
  const res = await call(path, {
    method, headers: { Authorization: `Bearer ${t}`, ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
  if (res.status === 401) {
    // The local server restarted, or the session was revoked. The next call starts a new one.
    safeStorage.removeItem(TOKEN);
  }
  return parse<T>(res);
}
