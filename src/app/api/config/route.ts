import type { ServerInfo } from '@/lib/contracts';
import { supabaseEnv } from '@/server/env';
import { route } from '@/server/http';

export const dynamic = 'force-dynamic';
export const GET = route(async (): Promise<ServerInfo> =>
  supabaseEnv ? { mode: 'supabase', supabaseUrl: supabaseEnv.url, supabaseAnonKey: supabaseEnv.anonKey } : { mode: 'local' });
